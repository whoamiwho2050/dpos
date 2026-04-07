// html5-qrcode ships source maps that point at .ts files not included in the package;
// webpack logs noisy ENOENT warnings. Safe to ignore for production bundles.
const ModuleScopePlugin = require('react-dev-utils/ModuleScopePlugin');

module.exports = {
  webpack: {
    configure: (webpackConfig) => {
      // npm workspaces hoist deps to repo root; CRA's ModuleScopePlugin blocks react-refresh there.
      webpackConfig.resolve.plugins = (webpackConfig.resolve.plugins || []).filter(
        (p) => !(p instanceof ModuleScopePlugin)
      );

      const existing = webpackConfig.ignoreWarnings;
      webpackConfig.ignoreWarnings = [
        ...(Array.isArray(existing) ? existing : existing ? [existing] : []),
        /Failed to parse source map/,
      ];
      return webpackConfig;
    },
  },
};
