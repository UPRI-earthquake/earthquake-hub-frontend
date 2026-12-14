type DeploymentEnvironment = 'development' | 'staging' | 'production';

const standaloneConfig = {
  deploymentEnvironment: import.meta.env.VITE_APP_ENV || (import.meta.env.DEV ? 'development' : 'production'),
  backend: import.meta.env.VITE_APP_BACKEND || 'http://localhost:5000',
  fdsnws: import.meta.env.VITE_APP_FDSNWS || '/fdsnws',
  secondaryFdsnws: import.meta.env.VITE_APP_RS_FDSNWS || '',
  ringserver: import.meta.env.VITE_APP_RINGSERVER_WS || '/ringserver/datalink',
  vapidKey: import.meta.env.VITE_APP_PUBLIC_VAPID_KEY || '',
  gaMeasurementId: import.meta.env.VITE_APP_GA_MEASUREMENT_ID || '',
  requireTunnel: '',
  ringserverUsername: '',
  version: '',
};

type PublicConfig = Record<keyof typeof standaloneConfig, string>;
let config: PublicConfig = standaloneConfig;

function endpoint(value: string, key: string, protocols: string[]) {
  const relative = value.startsWith('/') && !value.startsWith('//');
  const absolute = protocols.some((protocol) => value.startsWith(protocol + '//'));
  if ((!relative && !absolute) || /[\\\s]/.test(value)) {
    throw new Error(`Invalid ${key} URL`);
  }
  const url = new URL(value, window.location.origin);
  if (url.username || url.password || url.search || url.hash) {
    throw new Error(`Invalid ${key} URL`);
  }
  return value === '/' ? value : value.replace(/\/+$/, '');
}

export async function loadRuntimeConfig() {
  if (import.meta.env.VITE_REQUIRE_RUNTIME_CONFIG !== 'true') return;

  const response = await fetch('/config.js', { cache: 'no-store' });
  if (!response.ok) throw new Error(`Could not load /config.js (HTTP ${response.status})`);

  const input: unknown = await response.json();
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Expected a configuration object');
  }

  const runtime = {} as PublicConfig;
  for (const key of Object.keys(standaloneConfig) as (keyof PublicConfig)[]) {
    const value = (input as Record<string, unknown>)[key];
    if (typeof value !== 'string') throw new Error(`Expected a string for ${key}`);
    runtime[key] = value;
  }

  if (!['development', 'staging', 'production'].includes(runtime.deploymentEnvironment)) {
    throw new Error('Invalid deployment environment. Set EHUB_DEPLOYMENT_ENV.');
  }

  runtime.backend = endpoint(runtime.backend, 'backend', ['http:', 'https:']);
  runtime.fdsnws = endpoint(runtime.fdsnws, 'FDSNWS', ['http:', 'https:']);
  if (runtime.secondaryFdsnws) {
    runtime.secondaryFdsnws = endpoint(runtime.secondaryFdsnws, 'secondary FDSNWS', ['http:', 'https:']);
  }
  runtime.ringserver = endpoint(runtime.ringserver, 'ringserver', ['ws:', 'wss:']);
  if (runtime.gaMeasurementId && !/^G-[A-Z0-9]+$/.test(runtime.gaMeasurementId)) {
    throw new Error('Invalid GA4 measurement ID');
  }
  if (!['', 'true', 'false', '1', '0', 'yes', 'no', 'on', 'off'].includes(runtime.requireTunnel.toLowerCase())) {
    throw new Error('Invalid remote action tunnel setting');
  }
  config = runtime;
}

export function getPublicConfig() {
  return config;
}

export function getAppEnvironment(): DeploymentEnvironment | 'test' | null {
  return config.deploymentEnvironment as DeploymentEnvironment | 'test' | null;
}

export function ringserverWS() {
  const url = config.ringserver;
  if (!url.startsWith('/')) return url;
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${url}`;
}

export function getFDSNWS(variant: 'primary' | 'backup' = 'primary') {
  return variant === 'primary' ? config.fdsnws : config.secondaryFdsnws;
}
