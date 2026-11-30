# QA image for the live ECC matrix (`bun run qa:ecc --docker`).
#
# OpenCode 2.x does not finish activating plugin services, so the matrix is
# validated against 1.17.7 (the version the ECC extraction was QA'd on). The
# image name is fixed by the driver invocation, so pin the CLI here instead of
# relying on whatever `latest` resolves to on the runner.
FROM node:22-bookworm

RUN apt-get update \
 && apt-get install -y --no-install-recommends curl jq ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g opencode-ai@1.17.7 \
 && opencode --version

WORKDIR /workspaces/omo
