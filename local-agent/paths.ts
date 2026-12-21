import os from 'os';
import path from 'path';

export const AGENT_HOST = '127.0.0.1';
export const AGENT_PORT = Number(process.env.RETURNMASTER_AGENT_PORT || 17831);
export const AGENT_VERSION = '0.1.0';

export function dataDir(): string {
  const override = process.env.RETURNMASTER_DATA_DIR?.trim();
  if (override) return override;
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'ReturnMaster', 'data');
  }
  return path.join(os.homedir(), '.return-master', 'data');
}
