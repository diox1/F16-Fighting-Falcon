import {benchmark} from './benchmark.mjs';
const blood=process.argv.includes('--blood'),verifyOnly=process.argv.includes('--verify-only');
console.log(JSON.stringify(await benchmark(undefined,{blood,verifyOnly}),null,2));
