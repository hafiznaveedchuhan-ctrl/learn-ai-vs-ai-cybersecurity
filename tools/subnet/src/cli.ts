// Usage: npm run subnet -- 10.66.17.70/27            one subnet's details
//        npm run subnet -- --summary 10.66.17.0/25 10.66.17.128/25
import { subnetInfo, summarise } from "./ipv4.js";

const args = process.argv.slice(2);
if (args[0] === "--summary") {
  const s = summarise(args.slice(1));
  console.log(s ?? "These subnets can't be summarised into one route (gap, overlap or misaligned).");
} else if (args.length === 1) {
  const i = subnetInfo(args[0]!);
  console.log(`network    ${i.network}/${i.prefix}  (mask ${i.mask})`);
  console.log(`first host ${i.firstHost}`);
  console.log(`last host  ${i.lastHost}`);
  console.log(`broadcast  ${i.broadcast}`);
  console.log(`usable     ${i.usableHosts}`);
} else {
  console.log("Usage: npm run subnet -- <ip/len>   or   npm run subnet -- --summary <net/len> <net/len> ...");
  process.exit(1);
}
