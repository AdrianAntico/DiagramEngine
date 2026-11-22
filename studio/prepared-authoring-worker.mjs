import {parentPort, workerData} from "node:worker_threads";
import {compilePreparedTopology} from "./agent-topology.mjs";

try {
  parentPort.postMessage({result:compilePreparedTopology(workerData.document,workerData.topology)});
} catch (error) {
  parentPort.postMessage({error:String(error.message)});
}
