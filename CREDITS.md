# Credits and licence
Bone, skin and CT data: subject 019 of VSDFullBody, CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/).
Fischer MCM. Database of segmentations and surface models of bones of the entire lower body created from cadaver CT scans. Sci Data 2023. https://doi.org/10.1038/s41597-023-02669-z - data: https://zenodo.org/records/8302449
Original scans: Kistler M et al., Virtual Skeleton Database, https://zenodo.org/records/8270365
Changes: right thigh and knee cropped, turned to a neutral position, resampled to 0.8 mm, soft tissue smoothed, table removed, meshes simplified. On the Sawbone page the same leg is also reshaped to the owner's sawbone (js/ctfit.js). In assets/knee the knee of the same leg is bent to 45 degrees by computer: tibia, fibula and patella moved as rigid bones, soft tissue bent smoothly (tools/build_knee.py). The files in assets/ carry the same licence: credit, non-commercial, share alike.
X-ray, C-arm, headset and calibration code adapted from hakak01/hip-fracture-vr. three.js: MIT licence (lib/three/LICENSE).
