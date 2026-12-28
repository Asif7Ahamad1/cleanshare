# Unified toolkit implementation plan
1. Keep exact v0.4.0 baseline. Independent image, PDF, document and security workspaces each implement their assigned tests before code. Keep uniquely named modules, existing clean tools untouched.
2. Root integrates navigation, version marker and loopback-safe startup. Verify old-port collision, exact new build, no unrelated shutdown, clear launch failure. Keep Python 3 launcher no external installations.
3. Root implements application packager, safe renaming, ordered guided workflow presets (settings only; users deliberately select outputs for subsequent tools), ZIP integrity checks.
4. Run each workspace's browser flow, unit suite and original regression smoke tests. Check responsive nav, security headers and source bundle. Record tested/experimental/deferred features and their limits. Package ZIP with verified contents.
