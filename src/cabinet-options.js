export const lowerHandleOptions = {
  aluminium: { name: 'Aluminium G-profile', style: 'g-profile', color: '#c4c8cc' },
  'matte-black': { name: 'Matte Black G-profile', style: 'g-profile', color: '#28292b' },
  champagne: { name: 'Champagne G-profile', style: 'g-profile', color: '#b09879' },
};

export const upperHandleOptions = {
  bar: { name: 'Brass bar pull', style: 'handle', color: '#ab8150' },
  ...lowerHandleOptions,
  none: { name: 'Handleless' },
};

export const fabricationFields = {
  interiorEdgebanding: { label: 'Edgebanding Interior', min: 0, max: 10, step: 0.1 },
  exteriorEdgebanding: { label: 'Edgebanding Exterior', min: 0, max: 10, step: 0.1 },
  plyThickness: { label: 'Ply (BWP)', min: 9, max: 30, step: 1 },
};

export const defaultCabinetParameters = { interiorEdgebanding: 0.8, exteriorEdgebanding: 1, plyThickness: 16 };
