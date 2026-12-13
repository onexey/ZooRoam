# Repository instructions

## Stay inside the repository

- Never attempt to read or write files outside this repository. Everything needed for repository work is here.
- Create any temporary directory under the repository root and remove it when done.

## All changes go through pull requests

- For every change, including documentation, configuration, and small fixes, work on a non-default branch. Never commit or push directly to `main`.
- Run `node --test` before pushing changes.
- Commit and push the changes, then create a pull request targeting `main` (or update the existing PR for the branch). Do not consider the task complete until the PR exists.
- Always give the user the PR link as soon as it is created, and include it again in the final response.
- If permissions or authentication prevent pushing or creating the PR, report the blocker explicitly. Do not fall back to pushing to `main`.
- Do not merge the PR unless the user explicitly requests it.
