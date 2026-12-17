# Spec 4: Output Delivery

## Goal
Let customers download their 3D models in standard formats and share results with others.

## Current State
- PLY files are stored in R2 at `results/{jobId}/fused*.ply`
- The viewer page has individual download links per file
- Only PLY format available (not widely supported outside specialized tools)
- No bundled download (zip of all files)
- Layout analysis JSON is downloadable but not useful to customers
- No export to common formats (OBJ, glTF, STL)

## Architecture

### Download Formats

| Format | Use Case | Conversion |
|--------|----------|------------|
| PLY | Point clouds, raw data | Already produced |
| OBJ + MTL | Import into SketchUp, Blender, CAD | Convert from PLY on RunPod |
| glTF/GLB | Web viewers, AR apps, game engines | Convert from PLY on RunPod |
| STL | 3D printing (mesh only) | Convert from meshed PLY |
| ZIP bundle | Download everything at once | Bundle on Worker |

### Conversion Pipeline
Add format conversion as a post-processing step in `handler.py`:
- After dense reconstruction, convert `fused.ply` to OBJ and glTF
- Use `trimesh` (Python library, already compatible with the Docker image)
- Store converted files alongside PLY in R2: `results/{jobId}/fused.obj`, etc.

### Download API

| Endpoint | Description |
|----------|-------------|
| `GET /api/download/results/{jobId}/{filename}` | Single file download (existing) |
| `GET /api/export/{jobId}?format=zip` | ZIP bundle of all files for a job |
| `GET /api/export/{jobId}?format=obj` | Single-format download |
| `GET /api/export/{jobId}?format=gltf` | Single-format download |

### ZIP Bundle
- Worker streams a ZIP from R2 objects using `miniflare`-compatible streaming
- Include: all PLY files, OBJ files, layout JSON, a README.txt with measurement data
- Use `fflate` (lightweight JS zip library) or construct ZIP in the Worker

### Viewer Download Panel
- Add a "Download" dropdown to the viewer panel:
  - "Download all (ZIP)" - bundles everything
  - "Point cloud (PLY)" - current format
  - "3D model (OBJ)" - for CAD import
  - "3D model (glTF)" - for web/AR
  - "Room dimensions (PDF)" - formatted layout report (future)

## Implementation Steps

1. **Add `trimesh` to the Docker image**
   - Already available via pip in the COLMAP base image
   - Add `trimesh` and `pyglet` (for glTF export) to requirements or Dockerfile

2. **Add format conversion in `handler.py`**
   - New function `convert_formats(fused_ply_path, output_dir)`
   - Converts PLY to OBJ and glTF using trimesh
   - Run after dense reconstruction, before final upload
   - Upload converted files to R2

3. **Add ZIP bundle endpoint** in `worker/src/index.js`
   - `GET /api/export/{jobId}?format=zip`
   - Stream ZIP construction from R2 objects
   - Use `fflate` or similar lightweight zip library
   - Set `Content-Disposition: attachment; filename="scan-{jobId}.zip"`

4. **Add single-format download endpoints**
   - `GET /api/export/{jobId}?format=obj`
   - Returns the OBJ file, or 404 if not yet converted
   - Add a "Convert" button on viewer if formats not yet available (for old jobs)

5. **Update viewer download UI**
   - Replace individual file links with a dropdown panel
   - Show available formats based on what exists in R2
   - "Download all" button prominent

6. **Add on-demand conversion for existing jobs**
   - `POST /api/convert/{jobId}` triggers RunPod job to convert existing PLY files
   - Reuses the `remesh` pattern: download from R2, convert, upload back

## Files to Change
- `Dockerfile` - add `trimesh` dependency
- `handler.py` - format conversion after dense reconstruction
- `worker/src/index.js` - export endpoints, ZIP streaming, viewer download UI

## Dependencies
- None (can be built independently)
- Integrates with Spec 1 (auth checks on download endpoints)

## Testing
- Run a scan, verify OBJ and glTF files appear in R2 alongside PLY
- Download ZIP, verify it contains all formats and opens correctly
- Import OBJ into Blender/SketchUp, verify geometry is correct
- Open glTF in a web viewer, verify it renders
- Convert an existing (old) job's PLY files via the convert endpoint
