/** Registry shapes returned by Home Assistant's `config/*_registry/list` commands (only the fields we use). */

export type AreaEntry = {
  area_id: string;
  name: string;
  floor_id?: string | null;
  icon?: string | null;
};

/** A level of the house (Home Assistant calls every one a "floor", indoors or out). */
export type FloorEntry = {
  floor_id: string;
  name: string;
  /** Higher is further up; null when the owner did not set one. */
  level?: number | null;
  icon?: string | null;
};

export type DeviceEntry = {
  id: string;
  area_id: string | null;
  name: string | null;
  name_by_user: string | null;
  manufacturer?: string | null;
  model?: string | null;
};

export type EntityRegistryEntry = {
  entity_id: string;
  area_id: string | null;
  device_id: string | null;
  name: string | null;
  platform: string;
  hidden_by: string | null;
  disabled_by: string | null;
  entity_category: 'config' | 'diagnostic' | null;
  labels?: string[];
};

export type ConnectionStatus =
  /** Reading stored credentials at startup. */
  | 'loading'
  | 'signedOut'
  /** Credentials in hand, first connection in progress. */
  | 'connecting'
  | 'connected'
  /** Was connected; the client library is retrying in the background. */
  | 'reconnecting'
  /** Stored credentials exist but Home Assistant could not be reached. */
  | 'unreachable';
