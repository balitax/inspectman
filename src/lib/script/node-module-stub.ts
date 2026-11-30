// The QuickJS JS build contains a Node-only branch that imports "module". Browsers/extensions never take that branch;
// this stub stops the bundler from emitting an underscore-named placeholder file (Chrome refuses to load extensions
// containing files whose names start with "_").
export const createRequire = () => { throw new Error('Node "module" is not available in the browser') }
export default {}
