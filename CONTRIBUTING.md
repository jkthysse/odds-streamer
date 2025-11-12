# Contributing to Odds Streamer

We are thrilled you are considering contributing to the Odds Streamer project. This document outlines the process so you can help make the project better with confidence.

## Getting Started

1. **Fork and clone** the repository.
2. Install dependencies and build packages:
   ```bash
   npm install
   npm run build
   ```
3. Start the full stack locally with Docker:
   ```bash
   docker-compose up --build
   ```

## Development Workflow

- **Workspaces:** The repository is managed with npm workspaces. Each service lives in `services/<name>` and shares code from `packages/shared`.
- **Coding standards:** We use ESLint and Prettier. Please run `npm run lint` and `npm run format` before submitting.
- **Tests:** Run `npm test`. When adding new functionality, include appropriate unit and integration coverage.
- **Commits:** Follow the [Conventional Commits](https://www.conventionalcommits.org/) style (`feat:`, `fix:`, `chore:`, etc.).
- **Pull requests:** Fill in the PR template, link any related issues, and include screenshots or logs for noteworthy changes.

## Issues & Feature Requests

- Use GitHub Issues to report bugs or propose enhancements.
- When opening an issue, include:
  - Steps to reproduce
  - Expected vs actual behaviour
  - Logs or stack traces where available

## Code of Conduct

This project follows the [Contributor Covenant](https://www.contributor-covenant.org/). Please be respectful and supportive to fellow contributors.

## Questions?

Open a Discussion thread or reach out to the maintainers through GitHub. We appreciate your support!

