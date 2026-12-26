// SPDX-License-Identifier: Apache-2.0
// Visualizer's headless Cycles host. Each process handles one job in a private directory.
// Uses the session, mesh and shading APIs from the Blender Foundation Cycles source.
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <stdexcept>

#include "device/device.h"
#include "scene/camera.h"
#include "scene/integrator.h"
#include "scene/light.h"
#include "scene/mesh.h"
#include "scene/object.h"
#include "scene/scene.h"
#include "scene/shader_graph.h"
#include "scene/shader_nodes.h"
#include "session/output_driver.h"
#include "session/session.h"
#include "util/colorspace.h"
#include "util/image.h"
#include "util/log.h"
#include "util/path.h"
#include "util/system.h"
#include "util/version.h"

using namespace ccl;

namespace {
void require(bool valid, const char *reason)
{
  if (!valid) throw std::runtime_error(reason);
}

// No paths or shader programs are accepted from the UI.
struct Reader {
  std::ifstream stream{"scene.bin", std::ios::binary};
  void read(void *dst, size_t n) {
    require(bool(stream.read(static_cast<char *>(dst), n)), "Incomplete scene data.");
  }
  uint32_t number(uint32_t maximum, uint32_t minimum = 0) {
    uint32_t n;
    read(&n, sizeof n);
    require(n >= minimum && n <= maximum, "Invalid scene size or index.");
    return n;
  }
  float scalar() {
    float f;
    read(&f, sizeof f);
    require(std::isfinite(f) && std::abs(f) < 1e6f, "Invalid scene coordinate.");
    return f;
  }
  float3 vec() {
    const float x = scalar(), y = scalar(), z = scalar();
    return make_float3(x, y, z);
  }
  float2 pair() {
    const float x = scalar(), y = scalar();
    return make_float2(x, y);
  }
};

Transform basis(const float3 p, const float3 x, const float3 y, const float3 z)
{
  return make_transform(x.x, y.x, z.x, p.x, x.y, y.y, z.y, p.y, x.z, y.z, z.z, p.z);
}

void write_png(const string &name, int width, int height, int channels, const uint8_t *data)
{
  auto file = ImageOutput::create(name);
  const ImageSpec spec(width, height, channels, OIIO::TypeDesc::UINT8);
  require(file && file->open(name, spec) && file->write_image(OIIO::TypeDesc::UINT8, data)
          && file->close(), "Could not write image.");
}

string texture_name(int id) { return "texture-" + std::to_string(id) + ".png"; }

void read_camera(Reader &in, Camera *camera, int width, int height, bool plan)
{
  const float3 eye = in.vec(), right = in.vec(), up = in.vec(), forward = in.vec();
  const float hx = in.scalar(), hy = in.scalar(), shift = in.scalar();
  require(hx > 0 && hy > 0 && std::abs(dot(cross(right, up), forward)) > 0.99f,
          "Invalid camera.");
  camera->set_camera_type(plan ? CAMERA_ORTHOGRAPHIC : CAMERA_PERSPECTIVE);
  camera->set_matrix(basis(eye, right, up, forward));
  camera->set_full_width(width);
  camera->set_full_height(height);
  // View plane at unit depth matches the viewport rays, including lens shift.
  camera->set_fov(M_PI_2_F);
  camera->set_viewplane_left(-hx);
  camera->set_viewplane_right(hx);
  camera->set_viewplane_bottom(shift - hy);
  camera->set_viewplane_top(shift + hy);
}

void read_lights(Reader &in, Scene *scene, int count)
{
  auto graph = make_unique<ShaderGraph>();
  auto *sky = graph->create_node<BackgroundNode>();
  sky->set_color(in.vec());
  sky->set_strength(0.55f);
  graph->connect(sky->output("Background"), graph->output()->input("Surface"));
  scene->default_background->set_graph(std::move(graph));
  scene->default_background->tag_update(scene);

  auto lamp = make_unique<ShaderGraph>();
  auto *emit = lamp->create_node<EmissionNode>();
  emit->set_color(one_float3());
  emit->set_strength(1.0f);
  lamp->connect(emit->output("Emission"), lamp->output()->input("Surface"));
  scene->default_light->set_graph(std::move(lamp));
  scene->default_light->tag_update(scene);
  for (int i = 0; i < count; ++i) {
    const float3 center = in.vec(), u = in.vec(), v = in.vec(), normal = in.vec();
    const float3 radiance = in.vec();
    if (len(u) == 0 || len(v) == 0 || len(normal) == 0) continue;
    auto *light = scene->create_node<AreaLight>();
    light->set_sizeu(2 * len(u));
    light->set_sizev(2 * len(v));
    light->set_normalize(false);
    light->set_strength(radiance * M_PI_F);
    array<Node *> shaders;
    shaders.push_back_slow(scene->default_light);
    light->set_used_shaders(shaders);
    auto *object = scene->create_node<Object>();
    object->set_tfm(basis(center, normalize(u), normalize(v), -normalize(normal)));
    object->set_visibility(PATH_RAY_VISIBILITY_ALL & ~PATH_RAY_VISIBILITY_CAMERA);
    object->set_geometry(light);
  }
}

Shader *read_material(Reader &in, Scene *scene, int maps, float2 &repeat)
{
  const float3 color = in.vec();
  const float roughness = in.scalar(), metallic = in.scalar(), emission = in.scalar();
  repeat = in.pair();
  const int texture = in.number(maps);
  const bool wrap = in.number(1);
  auto graph = make_unique<ShaderGraph>();
  auto *bsdf = graph->create_node<PrincipledBsdfNode>();
  bsdf->set_base_color(color);
  bsdf->set_roughness(roughness);
  bsdf->set_metallic(metallic);
  if (emission > 0) {
    bsdf->set_emission_color(color);
    bsdf->set_emission_strength(emission);
  }
  if (texture) {
    auto *image = graph->create_node<ImageTextureNode>();
    image->set_filename(ustring(texture_name(texture).c_str()));
    image->set_colorspace(u_colorspace_srgb);
    image->set_extension(wrap ? EXTENSION_REPEAT : EXTENSION_EXTEND);
    auto *tint = graph->create_node<VectorMathNode>();
    tint->set_math_type(NODE_VECTOR_MATH_MULTIPLY);
    tint->set_vector2(color);
    graph->connect(image->output("Color"), tint->input("Vector1"));
    graph->connect(tint->output("Vector"), bsdf->input("Base Color"));
    if (emission > 0) graph->connect(tint->output("Vector"), bsdf->input("Emission Color"));
  }
  graph->connect(bsdf->output("BSDF"), graph->output()->input("Surface"));
  auto *shader = scene->create_node<Shader>();
  shader->set_graph(std::move(graph));
  shader->tag_update(scene);
  return shader;
}

void read_geometry(Reader &in, Scene *scene, int vertices, int faces, int materials, int maps)
{
  auto *mesh = scene->create_node<Mesh>();
  array<Node *> shaders;
  shaders.resize(materials);
  vector<float2> repeat(materials);
  for (int i = 0; i < materials; ++i) shaders[i] = read_material(in, scene, maps, repeat[i]);
  mesh->set_used_shaders(shaders);
  mesh->resize_mesh(vertices, faces);
  auto *points = mesh->get_position_for_write();
  for (int i = 0; i < vertices; ++i) points[i] = in.vec();
  auto *normals = mesh->attributes.add(ATTR_STD_VERTEX_NORMAL)->data_for_write<packed_normal>();
  for (int i = 0; i < vertices; ++i) normals[i] = packed_normal(in.vec());
  vector<float2> uv(vertices);
  for (auto &coord : uv) coord = in.pair();
  auto *triangles = mesh->get_triangles().data();
  for (int i = 0; i < 3 * faces; ++i) triangles[i] = in.number(vertices - 1);
  auto *corners = mesh->attributes.add(ATTR_STD_UV)->data_for_write<float2>();
  for (int face = 0; face < faces; ++face) {
    uint16_t material;
    in.read(&material, sizeof material);
    require(material < materials, "Invalid material reference.");
    mesh->get_shader()[face] = material;
    mesh->get_smooth()[face] = true;
    for (int j = 3 * face; j < 3 * face + 3; ++j) corners[j] = uv[triangles[j]] * repeat[material];
  }
  mesh->tag_triangles_modified();
  mesh->tag_shader_modified();
  mesh->tag_smooth_modified();
  auto *object = scene->create_node<Object>();
  object->set_geometry(mesh);
  object->set_tfm(transform_identity());
  for (int i = 1; i <= maps; ++i) {
    const int width = in.number(8192, 1), height = in.number(8192, 1);
    require(width * height <= 16777216, "Texture is too large.");
    vector<uint8_t> pixels(width * height * 4);
    in.read(pixels.data(), pixels.size());
    write_png(texture_name(i), width, height, 4, pixels.data());
  }
  require(in.stream.peek() == EOF, "Unexpected scene data.");
}

// The application needs a single display-ready PNG, with the same filmic curve
// as the browser renderer. Cycles stores linear RGBA starting at the bottom row.
class RenderOutput final : public OutputDriver {
 public:
  explicit RenderOutput(float exposure) : exposure_(exposure) {}
  bool written = false;
  void write_render_tile(const Tile &tile) override {
    if (!(tile.size == tile.full_size)) return;
    const int width = tile.size.x, height = tile.size.y;
    vector<float> rgba(width * height * 4);
    if (!tile.get_pass_pixels("combined", 4, rgba.data())) return;
    vector<uint8_t> rgb(width * height * 3);
    for (int y = 0; y < height; ++y) {
      for (int x = 0; x < width; ++x) {
        for (int channel = 0; channel < 3; ++channel) {
          float v = rgba[((height - y - 1) * width + x) * 4 + channel] * exposure_;
          v = std::isfinite(v) ? std::clamp(v, 0.0f, 16.0f) : 0.0f;
          const float t = v * (2.51f * v + 0.03f) / (v * (2.43f * v + 0.59f) + 0.14f);
          const float s = t <= 0.0031308f ? 12.92f * t : 1.055f * std::pow(t, 1.0f / 2.4f) - 0.055f;
          rgb[(y * width + x) * 3 + channel] = uint8_t(std::min(1.0f, s) * 255.0f + 0.5f);
        }
      }
    }
    try {
      write_png("render.png", width, height, 3, rgb.data());
      written = true;
    }
    catch (const std::exception &e) { std::fprintf(stderr, "%s\n", e.what()); }
  }
 private:
  float exposure_;
};

vector<DeviceInfo> devices(bool include_gpu)
{
  vector<DeviceInfo> result;
  for (const auto &device : Device::available_devices(DEVICE_MASK_CPU)) {
    if (device.type == DEVICE_CPU && device.error_msg.empty()) result.push_back(device);
  }
  require(!result.empty(), "No CPU available to Cycles.");
  if (include_gpu) {
    for (const auto &gpu : Device::available_devices(DEVICE_MASK_CUDA | DEVICE_MASK_HIP |
                                                     DEVICE_MASK_METAL | DEVICE_MASK_ONEAPI)) {
      if (!gpu.meets_driver_requirement || !gpu.error_msg.empty()) continue;
      if (gpu.type == DEVICE_CUDA || gpu.type == DEVICE_HIP ||
          gpu.type == DEVICE_METAL || gpu.type == DEVICE_ONEAPI) {
        result.push_back(gpu);
        break; // Keep the CPU active even on systems with many GPUs.
      }
    }
  }
  return result;
}

void render(bool hybrid)
{
  const auto selected = devices(hybrid);
  require(!hybrid || selected.size() == 2, "No compatible GPU available.");
  Reader in;
  char signature[8];
  in.read(signature, sizeof signature);
  require(string(signature, 8) == "HVCCL001", "Unknown scene format.");
  const int width = in.number(2400, 1), height = in.number(1500, 1);
  const int samples = in.number(512, 1), bounces = in.number(16, 1);
  const bool plan = in.number(1);
  const int vertices = in.number(3600000, 3), faces = in.number(1200000, 1);
  const int materials = in.number(16384, 1), lights = in.number(4096), maps = in.number(2048);

  SessionParams params;
  params.headless = true;
  params.background = true;
  params.use_auto_tile = false;
  params.samples = samples;
  params.denoise_device = selected.front();
  params.device = Device::get_multi_device(selected, params.threads, true);
  require(!hybrid || params.device.type == DEVICE_MULTI, "Insufficient CPU threads for hybrid rendering.");
  SceneParams scene_params;
  std::atomic<int> last{-1};
  Session session(params, scene_params);
  Scene *scene = session.scene.get();
  read_camera(in, scene->camera, width, height, plan);
  const float exposure = in.scalar();
  read_lights(in, scene, lights);
  read_geometry(in, scene, vertices, faces, materials, maps);
  scene->integrator->set_max_bounce(bounces);
  scene->integrator->set_sample_clamp_indirect(6.0f);
  if (params.denoise_device.denoisers & DENOISER_OPENIMAGEDENOISE) {
    scene->integrator->set_denoiser_type(DENOISER_OPENIMAGEDENOISE);
    scene->integrator->set_denoise_use_gpu(false);
    scene->integrator->set_use_denoise(true);
  }
  auto *pass = scene->create_node<Pass>();
  pass->set_name(ustring("combined"));
  pass->set_type(PASS_COMBINED);
  auto output = make_unique<RenderOutput>(exposure);
  auto *result = output.get();
  session.set_output_driver(std::move(output));
  BufferParams buffer;
  buffer.width = buffer.full_width = width;
  buffer.height = buffer.full_height = height;
  session.progress.set_update_callback([&] {
    int p = int(100 * session.progress.get_progress());
    if (p > last.load() && p > last.exchange(p)) {
      std::printf("PROGRESS %d\n", p);
      std::fflush(stdout);
    }
  });
  session.reset(params, buffer);
  session.start();
  session.wait();
  if (session.progress.get_error()) throw std::runtime_error(session.progress.get_error_message());
  require(result->written, "Cycles did not produce an image.");
}
} // namespace

int main(int argc, const char **argv)
{
  log_init(nullptr);
  path_init();
  system_max_open_files_ensure();
  try {
    const string arg = argc == 2 ? argv[1] : "";
    if (arg == "--devices") {
      for (const auto &info : devices(true)) {
        std::printf("DEVICE %s %s\n", Device::string_from_type(info.type).c_str(),
                    info.description.c_str());
      }
    }
    else if (arg == "--version") std::printf("Cycles %s\n", CYCLES_VERSION_STRING);
    else if (arg == "--cpu" || arg == "--hybrid") render(arg == "--hybrid");
    else throw std::runtime_error("Expected --devices, --cpu or --hybrid.");
    return 0;
  }
  catch (const std::exception &e) {
    std::fprintf(stderr, "Cycles: %s\n", e.what());
    return 1;
  }
}
