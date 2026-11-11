// The desktop's own cosmos.gl and luma.gl, for the graph measure's tests that
// run the app's modules beside them (audit/graph, app-gpu-layout): imported
// from here, they resolve from packages/desktop/node_modules, the copy the
// app's modules import, where audit/graph's own copy would be a second one
// on the same WebGL context.
export { GraphSimulation } from '@cosmos.gl/graph'
export { webgl2Adapter } from '@luma.gl/webgl'
