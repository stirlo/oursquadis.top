# Solar System - Halley's Comet Perspective

A 3D visualization of our solar system from Halley's Comet's perspective, created using Three.js. The simulation compresses the comet's roughly 76-year orbit into a 90-second visualization, allowing viewers to ride through the journey.

## Features

- Real-time 3D visualization of the solar system
- Perspective view from Halley's Comet
- Cel-shaded rendering for artistic visualization
- Accurate planetary textures
- Time-compressed orbital simulation
- Keplerian acceleration through perihelion and a retrograde inclined orbit
- Ride camera aligned with the comet's velocity, with free, top and side views
- Solar-facing coma and tail that strengthen near the Sun
- Mobile-friendly and cross-browser compatible
- Responsive design

## Technologies Used

- Three.js for 3D rendering
- WebGL for hardware acceleration
- ES6 Modules for code organization
- CDN delivery for optimal performance

## Setup

1. Clone the repository
2. No build process required - files can be served directly
3. Open `index.html` in a modern web browser

## Usage

The visualization automatically starts when the page loads, showing:
- The sun with realistic lighting
- All major planets with accurate textures
- Halley's Comet's perspective as it travels through the solar system
- Compressed time scale (80 seconds per orbit instead of 76 years)

## Credits

Planet textures sourced from [NASA's public domain imagery](https://nasa.gov).

## License

This project is licensed under the Mozilla Public License 2.0 - see the [LICENSE](LICENSE) file for details.

## Acknowledgments

- Three.js community for their excellent documentation and examples
- NASA for planetary textures and astronomical data

## Close flybys

Choose **Flybys** to tour the planets, Moon, Sun, asteroid belt and Halley.
Pick a destination from the same controls to repeat its pass. A direct link
such as `?flyby=Saturn&q=high` starts at that destination. **Ride Halley**
returns to the comet's orbital camera.

Close views layer procedural terrain relief, craters, cloud layers and
bands onto the existing maps. The shader calculates ring and belt particle
positions on the GPU, with a bounded particle budget per quality tier.
The relative sizes and the surface imagery in the tour are illustrative.

At 1× the Grand tour runs in about eight minutes. Each destination has a
36-second pass and transfers take four seconds. **Close up** skips to the
limb of the current body. The speed selector controls the observing pass
and scene motion. Transfers keep their own pace. **Sound** enables an
original destination-based ambient score. Its motif uses a small optional
WebAssembly module and an equivalent JavaScript implementation.

The Sun is the light source throughout the scene. Its soft corona works
in WebGL2. The Sun flyby can add extended-range WebGPU highlights where
supported. Use `?flyby=Sun&hdr=1` to exercise the extended-range renderer
or `?flyby=Sun&hdr=0` to stay with the standard-range corona.
