const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Watch all files in the monorepo
config.watchFolders = [monorepoRoot];

// Let Metro know where to resolve packages from
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];

// Force resolving nested packages to the root
config.resolver.disableHierarchicalLookup = true;

// In monorepo, expo is hoisted to root node_modules.
// expo/AppEntry.js does `import App from '../../App'` which resolves
// relative to root/node_modules/expo/ — pointing to root, not our app.
// Intercept that resolution and point to our index.js instead.
const originalResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Redirect ../../App (from expo/AppEntry.js) to our entry
  if (moduleName === '../../App' && context.originModulePath?.includes('expo/AppEntry')) {
    return {
      filePath: path.resolve(projectRoot, 'index.js'),
      type: 'sourceFile',
    };
  }
  // Also catch direct expo/AppEntry references
  if (moduleName === 'expo/AppEntry') {
    return {
      filePath: path.resolve(projectRoot, 'index.js'),
      type: 'sourceFile',
    };
  }
  if (originalResolveRequest) {
    return originalResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
