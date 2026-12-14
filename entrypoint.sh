#!/bin/sh
set -eu

# Only these public values are serialized. Never dump the container environment.
config_dir=/usr/share/nginx/html
tmp=$(mktemp "$config_dir/.config.XXXXXX")
trap 'rm -f "$tmp"' EXIT

jq -n '
  def setting($key; $default): env[$key] | if . == null or . == "" then $default else . end;
  {
    deploymentEnvironment: setting("EHUB_DEPLOYMENT_ENV"; ""),
    backend: setting("REACT_APP_BACKEND"; "/api"),
    fdsnws: setting("REACT_APP_FDSNWS"; "/fdsnws"),
    secondaryFdsnws: setting("REACT_APP_RS_FDSNWS"; ""),
    ringserver: setting("REACT_APP_RINGSERVER_WS"; "/ringserver/datalink"),
    vapidKey: setting("REACT_APP_PUBLIC_VAPID_KEY"; ""),
    gaMeasurementId: setting("REACT_APP_GA_MEASUREMENT_ID"; ""),
    requireTunnel: setting("REACT_APP_REMOTE_ACTION_REQUIRE_TUNNEL"; ""),
    ringserverUsername: setting("REACT_APP_DEFAULT_RINGSERVER_USERNAME"; ""),
    version: setting("REACT_APP_VERSION"; "")
  }
' > "$tmp"

chmod 644 "$tmp"
mv -f "$tmp" "$config_dir/config.js"
