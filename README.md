# Portfolio

A personal portfolio website presented as an interactive architectural magazine.

The UI was designed in Figma and draws inspiration from *Kinfolk* magazine.

Deployed on Vercel: [cameronh.com](https://cameronh.com)

## Architecture

- **Rendering:** three.js (WebGL) with Vite and TypeScript, no framework
- **Text:** Canvas 2D for magazine pages and cards, troika-three-text for the header
- **Layout:** Yoga (flexbox) for page and card content
- **Magazine interaction:** custom skinned-mesh page curl with drag, click and keyboard flipping
- **Media:** local assets served from `public/`

## Project structure

```text
src/
├── core/                   # Renderer stage, pointer input, tweening, asset loading
├── layout/                 # Yoga node trees and canvas drawing for page and card content
├── magazine/               # Book, sheets and page renderer
│   └── pages/              # Individual magazine page layouts
├── scene/                  # Camera rig, desk, and lighting
├── state/                  # Magazine navigation state
├── ui/                     # Header, sticky note, business card, and accessibility DOM mirror
├── main.ts                 # Entry point that wires the scene together
├── theme.ts                # Colors and shared design tokens
└── style.css               # Global styles
public/
├── desk/                   # Background textures
├── fonts/                  # Font files
└── pages/                  # Portfolio images, video, and document assets
```
