#!/bin/sh
set -eu

# The app reads its signing keys from files; ECS delivers secrets as
# environment variables. This is the only place the two meet.
KEY_DIR="${JWT_KEY_DIR:-/tmp/keys}"

if [ -n "${JWT_PRIVATE_KEY:-}" ] && [ -n "${JWT_PUBLIC_KEY:-}" ]; then
  mkdir -p "$KEY_DIR"
  printf '%s' "$JWT_PRIVATE_KEY" > "$KEY_DIR/jwt.private.pem"
  printf '%s' "$JWT_PUBLIC_KEY" > "$KEY_DIR/jwt.public.pem"
  chmod 400 "$KEY_DIR/jwt.private.pem" "$KEY_DIR/jwt.public.pem"

  export JWT_PRIVATE_KEY_PATH="$KEY_DIR/jwt.private.pem"
  export JWT_PUBLIC_KEY_PATH="$KEY_DIR/jwt.public.pem"
  # Unset so the material is not in the environment of the process, where any
  # crash dump or /proc read would pick it up.
  unset JWT_PRIVATE_KEY JWT_PUBLIC_KEY
fi

exec "$@"
