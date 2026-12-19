import * as THREE from 'three';

const roomURL = new URL('../assets/clinic.jpg', import.meta.url);

/** Swap only after decoding and filtering succeed. The caller owns the studio. */
export async function applyClinicEnvironment(renderer, scene, { intensity = 0.55, blur = 0.6 } = {}) {
  const room = await new THREE.TextureLoader().loadAsync(roomURL.href);
  room.colorSpace = THREE.SRGBColorSpace;
  room.mapping = THREE.EquirectangularReflectionMapping;

  let pmrem, target;
  try {
    pmrem = new THREE.PMREMGenerator(renderer);
    target = pmrem.fromEquirectangular(room);
  } catch (error) {
    room.dispose();
    throw error;
  } finally {
    pmrem?.dispose();
  }

  const previous = {
    environment: scene.environment, intensity: scene.environmentIntensity,
    background: scene.background, blur: scene.backgroundBlurriness,
    brightness: scene.backgroundIntensity,
    envRotation: scene.environmentRotation.clone(),
    bgRotation: scene.backgroundRotation.clone()
  };
  // A latitude/longitude photo is Y-up. In the clinic +Z points at the ceiling.
  scene.environmentRotation.set(Math.PI / 2, 0, 0);
  scene.backgroundRotation.copy(scene.environmentRotation);
  scene.environment = target.texture;
  scene.environmentIntensity = intensity;
  scene.background = room;
  scene.backgroundBlurriness = blur;
  scene.backgroundIntensity = intensity;

  let disposed = false;
  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      // Do not clobber a replacement applied later by the scene owner.
      if (scene.environment === target.texture) {
        scene.environment = previous.environment;
        scene.environmentIntensity = previous.intensity;
        scene.environmentRotation.copy(previous.envRotation);
      }
      if (scene.background === room) {
        scene.background = previous.background;
        scene.backgroundBlurriness = previous.blur;
        scene.backgroundIntensity = previous.brightness;
        scene.backgroundRotation.copy(previous.bgRotation);
      }
      target.dispose();
      room.dispose();
    }
  };
}
