# React + Vite

## Frontend development with Docker

From the project root, start the development frontend with:

```sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build frontend
```

Open http://localhost. Changes to local frontend files are reflected automatically
through Vite hot reload. The backend also rebuilds and restarts when Go source or
module files change. API requests are proxied to the Docker backend. The first
startup also starts the frontend's dependencies if needed.

To start or rebuild the development backend directly:

```sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build backend
```

If `package.json` or `package-lock.json` changes, install the updated dependencies:

```sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml exec frontend npm ci
```

To return to the production frontend, run:

```sh
docker compose up -d --no-deps --build frontend
```

To return to the production backend, run `docker compose up -d --no-deps --build backend`.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
