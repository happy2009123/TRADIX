import { AssetClass } from '../../types/market';

export interface FutureProviderDescriptor {
  id: string;
  name: string;
  assetClasses: AssetClass[];
  requiresBackendProxy: boolean;
  description: string;
}

export const FUTURE_PROVIDERS: FutureProviderDescriptor[] = [
  {
    id: 'mt5-bridge',
    name: 'MetaTrader 5 Bridge (Customer Terminal)',
    assetClasses: ['forex', 'commodities', 'indices', 'stocks'],
    requiresBackendProxy: true,
    description:
      'Connects your own Windows MT5 terminal via TRADIX_EA.mq5 using revocable hashed device tokens and zero-VPS HTTPS polling.',
  },
  {
    id: 'massive',
    name: 'Polygon / Massive (Equities & FX)',
    assetClasses: ['stocks', 'forex', 'indices'],
    requiresBackendProxy: true,
    description: 'Institutional equities, options, and FX feed (optional API key required).',
  },
];
