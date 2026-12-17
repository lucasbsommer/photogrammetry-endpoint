# Spec 6: Scale + Measurement UX

## Goal
Make the measurement and scale calibration flow self-serve for customers who have no photogrammetry experience.

## Current State
- Scale calibration requires: draw a measurement line, click "set", enter the real-world length.
- Measurements persist in localStorage (client) and R2 (server-side scale factor).
- Auto-measurement detects walls/floors/ceilings and shows dimension lines.
- No guidance on how to calibrate. Customers won't know what "set" means.
- Units default to raw COLMAP units until calibrated.

## Architecture

### Guided Calibration Flow
When a customer first opens a viewer with no scale set:
1. **Banner**: "This model needs calibration to show real measurements. Know the size of anything in this room?"
2. **Option A - Reference object**: "Place a measurement line on something you know the size of (a door is usually 6'8\" or 80 inches)"
3. **Option B - Skip**: "Skip for now - measurements will show relative sizes"
4. Customer draws a line on a known object, enters the real length
5. All measurements and auto-dimensions instantly update to real units
6. Banner disappears, calibration saved to R2

### Common Reference Objects (suggested defaults)
Show a list of common reference sizes to speed calibration:
- Standard door height: 6'8" (80")
- Standard door width: 36"
- Standard ceiling height: 8'0"
- Standard countertop height: 36"
- Light switch height from floor: 48"
- Custom: enter your own

### Improved Measurement UX
- **Snap to surface**: When placing a measurement point, snap to the nearest dense point (already done via raycasting, but make threshold larger)
- **Perpendicular snap**: When measuring wall-to-wall, offer to snap the line perpendicular to the detected plane
- **Quick measure**: Double-click two points rapidly to place a measurement without entering "measure mode"
- **Measurement labels**: Show labels directly on the 3D view (already done) with improved styling
- **Undo**: Ctrl+Z to remove last measurement

### Auto-Measurement Improvements
- When scale is set, auto-dimensions show in real units automatically
- Add confidence indicator: solid line = high confidence, dashed = low (already done)
- Add "Verify" button next to low-confidence dimensions: draws a measurement line at that location for manual verification
- Group dimensions: "Room 1: 12'3" x 14'8" x 8'0" ceiling"

### Measurement Report
- "Export measurements" button generates a simple report:
  - Room dimensions (from auto-measurement)
  - Manual measurements with labels
  - Scale factor and reference used
  - Date and job ID
- Format: downloadable text/PDF or copyable text summary

## Implementation Steps

1. **Add calibration onboarding banner**
   - Show when no scale is set for the current model
   - Guided flow: "Click two points on a [door/window/counter]..."
   - Quick-pick reference sizes
   - Dismiss on calibration or skip

2. **Add reference object picker**
   - Dropdown or card layout showing common objects + their sizes
   - Selecting one pre-fills the "set" dialog
   - "Custom" option for entering arbitrary size

3. **Improve measurement point placement**
   - Increase raycast threshold slightly for easier clicking
   - Add visual feedback: cursor changes near surfaces, point preview shows before click
   - Keyboard shortcut: Escape cancels, Delete removes selected

4. **Add perpendicular snap for wall-to-wall**
   - When a measurement starts on a detected plane, offer to constrain to perpendicular
   - Toggle with Shift key

5. **Improve auto-dimension display**
   - Show room summary: "Room 1: W x L x H"
   - Add "Verify" button for low-confidence dimensions
   - Better label positioning (avoid overlap)

6. **Add measurement export**
   - "Copy measurements" button copies formatted text to clipboard
   - Include room dimensions, manual measurements, scale info
   - Format as a simple text report

7. **Mobile-friendly measurement**
   - Touch-friendly point placement (larger hit area)
   - Pinch-to-zoom doesn't trigger measurement
   - Long press to start measurement, tap to place second point

## Files to Change
- `worker/src/index.js` - viewer page (measurement UI, calibration flow, export)
- No backend changes needed (measurement is client-side, scale already saves to R2)

## Dependencies
- None (can be built independently)
- Benefits from Spec 1 (auth) for personalized defaults

## Testing
- Open viewer with no scale, verify calibration banner appears
- Select "standard door height", draw line on a door, verify all dimensions update
- Skip calibration, verify measurements show in relative units
- Export measurements, verify report contains all data
- Test on mobile: verify touch controls work for measurement
- Verify low-confidence dimensions show dashed lines with "Verify" button
