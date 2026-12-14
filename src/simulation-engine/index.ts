export { EventQueue, type ScheduledItem } from './EventQueue';
export { SeededRng } from './SeededRng';
export { SimulationEngine } from './SimulationEngine';
export { SIMULATION_PRESETS } from './presets';
export type { ProtocolDriver, ProtocolHost } from './protocols/ProtocolDriver';
export { BullyProtocolDriver } from './protocols/bullyElection';
export { RaftProtocolDriver } from './protocols/raftConsensus';
export {
  getFaultTraceMetadata,
  SIMULATION_ENGINE_VERSION,
  TRACE_FORMAT_VERSION,
  validateAndParseFaultTrace,
  type FaultTraceMetadata,
} from './faultTrace';
