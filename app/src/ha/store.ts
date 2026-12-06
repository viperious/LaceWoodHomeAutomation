import type { HassConfig, HassEntities, HassUser } from 'home-assistant-js-websocket';
import { create } from 'zustand';

import type {
  AreaEntry,
  ConnectionStatus,
  DeviceEntry,
  EntityRegistryEntry,
  FloorEntry,
} from './types';

export type HaState = {
  status: ConnectionStatus;
  /** Message for the sign-in or unreachable screen. */
  error: string | null;
  hassUrl: string | null;
  user: HassUser | null;
  config: HassConfig | null;
  entities: HassEntities;
  floors: Record<string, FloorEntry>;
  areas: Record<string, AreaEntry>;
  devices: Record<string, DeviceEntry>;
  entityRegistry: Record<string, EntityRegistryEntry>;
};

type HaData = Pick<
  HaState,
  'user' | 'config' | 'entities' | 'floors' | 'areas' | 'devices' | 'entityRegistry'
>;

const emptyData: HaData = {
  user: null,
  config: null,
  entities: {},
  floors: {},
  areas: {},
  devices: {},
  entityRegistry: {},
};

export const initialHaState: HaState = {
  status: 'loading',
  error: null,
  hassUrl: null,
  ...emptyData,
};

export const useHaStore = create<HaState>(() => initialHaState);

/** Drop everything learned from Home Assistant, keeping status/error/url as given. */
export function resetHaData(next: Pick<HaState, 'status' | 'error' | 'hassUrl'>): void {
  useHaStore.setState({ ...emptyData, ...next });
}
