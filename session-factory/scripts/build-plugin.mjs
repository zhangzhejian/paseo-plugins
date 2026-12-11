import {build} from 'esbuild';
// three 打进客户端包；react、react-native 和 Paseo SDK 由宿主提供。
const external=['react','react/*','react-dom','react-native','@getpaseo/*','zod'];
await Promise.all([
  build({entryPoints:['index.client.tsx'],outfile:'dist/plugin-client.js',bundle:true,format:'esm',platform:'browser',external,jsx:'automatic',target:'es2022',minify:true}),
  build({entryPoints:['index.server.ts'],outfile:'dist/plugin-server.js',bundle:true,format:'esm',platform:'node',packages:'external',target:'es2022'}),
]);
console.log('session-factory: client and server bundles built.');
