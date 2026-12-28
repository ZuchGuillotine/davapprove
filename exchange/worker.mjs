import { findParcels } from "./parcels.mjs";
import {WorkerEntrypoint} from "cloudflare:workers";
import {contract, deliver,products} from "./project.mjs";
// Only a private Cloudflare service binding can invoke this named entrypoint.
// There is no web, MCP, preview URL, or customer-supplied snapshot path here.
export default {fetch(){return new Response(null,{status:404})}};
export class ReportService extends WorkerEntrypoint {
  describe(){return {contract,products}}
  async searchParcels(input){ return findParcels(input) }
  async issue({kind,input,order}){
    if(!/^[a-f0-9-]{36}$/.test(order)||!products.includes(kind))throw Error("Unknown order");
    try{return await deliver(kind,input)}
    catch{return null}
  }
}
