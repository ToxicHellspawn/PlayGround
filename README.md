# PlayGround

<!-- omgithub:readme:start -->
## 🚀 Build, play, and remix with OMGithub

**Created using [OMGithub.com](https://go.ondev.store/).**

[![OMGithub](https://img.shields.io/badge/OMGithub-Open%20project-orange?style=for-the-badge)](https://go.ondev.store/ToxicHellspawn/PlayGround)
[![GitHub](https://img.shields.io/badge/GitHub-Source-181717?logo=github&style=for-the-badge)](https://github.com/ToxicHellspawn/PlayGround)

- 🎮 [Open the project](https://go.ondev.store/ToxicHellspawn/PlayGround).
- ✨ [Remix this project](https://go.ondev.store/ToxicHellspawn/PlayGround?remix=1).
- 💻 [Explore the source](https://github.com/ToxicHellspawn/PlayGround).
- 🛠️ [Check build runs](https://github.com/ToxicHellspawn/PlayGround/actions).
- 🐛 [Report an issue](https://github.com/ToxicHellspawn/PlayGround/issues).
- 👤 [Explore the creator's projects](https://go.ondev.store/ToxicHellspawn).
- 🌍 [Create with OMGithub](https://go.ondev.store/).
<!-- omgithub:readme:end -->

## HELLSECTOR — Third-Person Demon Assault

An original, self-contained browser game built with Three.js, procedural textures, and Web Audio. Fight through UEC Outpost 9, recover the red keycard, open the exit bulkhead, and reach the extraction pad. All art, audio, and code are original; no classic FPS assets are used.

### Run

The game uses ES modules, so serve the folder over HTTP:

```bash
python3 -m http.server 3002
```

Then open <http://localhost:3002/>.

### Controls

| Input | Action |
| --- | --- |
| `W A S D` | Move |
| Mouse | Look / aim |
| Left mouse | Fire |
| `Shift` | Sprint |
| `1` `2` `3` | Switch weapon |
| `V` | Kick |
| `E` | Use / open bulkhead |
| `M` | Mute |
| `Esc` | Pause |

On touch devices, use the left stick to move, drag the right side to look, and the on-screen buttons to fire, kick, jump, and swap weapons.

### Controller

Connect a standard gamepad (Xbox, PlayStation, Switch Pro, or similar) and press any button to link it.

| Input | Action |
| --- | --- |
| Left stick | Move |
| Right stick | Look / aim |
| `RT` | Fire |
| `LT` | Focus aim |
| `A` | Jump / confirm |
| `B` | Kick / back |
| `X` | Use / open bulkhead |
| `Y` | Cycle weapon |
| `LB` / `RB` | Previous / next weapon |
| `L3` (left-stick click) | Sprint |
| `Start` / `View` | Pause / resume |

The pause menu supports `A` resume, `X` restart, and `Y` quit. On death or victory, `A` restarts and `B` returns to the title. Haptic feedback is used for firing and damage when the browser exposes a vibration actuator.

### Screenshots

Visual checks are saved under `screenshots/` (ignored by git), with the latest desktop and mobile captures in `screenshots/final/`.
