'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  clearLegacyCredentialStorage,
  loadConnectionStates,
  marketplaceApi,
  marketplaceGet,
  saveConnectionState,
  setCsrfToken,
} from '@/marketplace/clientStore';
import {
  ConnectionState,
  ConnectionStatus,
  MarketplaceCredentials,
  MarketplaceId,
} from '@/marketplace/types';

const LABELS: Record<MarketplaceId, string> = {
  sellmate: '셀메이트',
  smartstore: '네이버 스마트스토어',
  coupang: '쿠팡',
  zigzag: '지그재그',
};

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  connected: '연결 완료',
  disconnected: '연결되지 않음',
  auth_error: '인증 오류',
  permission_denied: '권한 부족',
  api_error: 'API 응답 오류',
};

const FIELDS: Record<MarketplaceId, { key: keyof MarketplaceCredentials; label: string; secret?: boolean }[]> = {
  sellmate: [
    { key: 'domain', label: '셀메이트 도메인' },
    { key: 'apiKey', label: 'API Key', secret: true },
    { key: 'productListUrl', label: '상품 조회 URL (발급 문서)' },
  ],
  smartstore: [
    { key: 'clientId', label: 'Application ID' },
    { key: 'clientSecret', label: 'Application Secret', secret: true },
  ],
  coupang: [
    { key: 'accessKey', label: 'Access Key' },
    { key: 'secretKey', label: 'Secret Key', secret: true },
    { key: 'vendorId', label: '판매자 ID (Vendor ID)' },
  ],
  zigzag: [
    { key: 'accessKey', label: 'Access Key' },
    { key: 'secretKey', label: 'Secret Key', secret: true },
  ],
};

function emptyForm(): MarketplaceCredentials {
  return {};
}

export default function MarketplaceSettings() {
  const [stored, setStored] = useState<Partial<Record<MarketplaceId, { masked: Record<string, string> }>>>({});
  const [states, setStates] = useState<Partial<Record<MarketplaceId, ConnectionState>>>({});
  const [editing, setEditing] = useState<MarketplaceId | null>(null);
  const [form, setForm] = useState<MarketplaceCredentials>(emptyForm());
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [password, setPassword] = useState('');
  const [loggedIn, setLoggedIn] = useState(false);
  const [role, setRole] = useState('');

  const refresh = async () => {
    setStates(loadConnectionStates());
    try {
      const session = await marketplaceGet<{ authenticated: boolean; role: string; csrf: string }>('/api/marketplace/session/');
      setCsrfToken(session.csrf);
      setLoggedIn(true);
      setRole(session.role);
      const saved = await marketplaceGet<{ stored: Partial<Record<MarketplaceId, { masked: Record<string, string> }>> }>('/api/marketplace/credentials/');
      setStored(saved.stored || {});
    } catch {
      setLoggedIn(false);
      setRole('');
      setStored({});
    }
  };

  useEffect(() => {
    clearLegacyCredentialStorage();
    refresh();
  }, []);

  const login = async () => {
    setBusy('login');
    try {
      const session = await marketplaceApi<{ role: string; csrf: string }>('/api/marketplace/session/', { password });
      setCsrfToken(session.csrf);
      setPassword('');
      setMessage('로그인했습니다.');
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '로그인 실패');
    } finally {
      setBusy(null);
    }
  };

  const logout = async () => {
    setBusy('logout');
    try {
      await marketplaceApi('/api/marketplace/session/', {}, 'DELETE');
      setCsrfToken('');
      setLoggedIn(false);
      setStored({});
      setMessage('로그아웃했습니다.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '로그아웃 실패');
    } finally {
      setBusy(null);
    }
  };

  const cards = useMemo(() => (Object.keys(LABELS) as MarketplaceId[]), []);

  const startEdit = (marketplace: MarketplaceId) => {
    setEditing(marketplace);
    setForm(emptyForm());
    setMessage('');
  };

  const save = async (marketplace: MarketplaceId) => {
    setBusy(`save-${marketplace}`);
    try {
      await marketplaceApi('/api/marketplace/credentials/', {
        marketplace,
        credentials: form,
      });
      await refresh();
      saveConnectionState({
        marketplace,
        status: states[marketplace]?.status === 'connected' ? 'connected' : 'disconnected',
        lastTestAt: states[marketplace]?.lastTestAt,
        lastSuccessSyncAt: states[marketplace]?.lastSuccessSyncAt,
        authError: false,
      });
      setForm(emptyForm());
      setEditing(null);
      setMessage(`${LABELS[marketplace]} 인증정보를 암호화해 저장했습니다.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '저장 실패');
    } finally {
      setBusy(null);
    }
  };

  const test = async (marketplace: MarketplaceId) => {
    if (marketplace !== 'zigzag' && !stored[marketplace]) {
      setMessage('먼저 인증정보를 저장하세요.');
      return;
    }
    setBusy(`test-${marketplace}`);
    try {
      const result = await marketplaceApi<{
        status: ConnectionStatus;
        message: string;
        testedAt: string;
      }>('/api/marketplace/test/', { marketplace });
      saveConnectionState({
        marketplace,
        status: result.status,
        lastTestAt: result.testedAt,
        lastSuccessSyncAt: states[marketplace]?.lastSuccessSyncAt,
        lastError: result.status === 'connected' ? undefined : result.message,
        authError: result.status === 'auth_error',
      });
      await refresh();
      setMessage(`${LABELS[marketplace]}: ${result.message}`);
    } catch (error) {
      saveConnectionState({
        marketplace,
        status: 'api_error',
        lastTestAt: new Date().toISOString(),
        lastSuccessSyncAt: states[marketplace]?.lastSuccessSyncAt,
        lastError: error instanceof Error ? error.message : '연결 테스트 실패',
        authError: false,
      });
      await refresh();
      setMessage(error instanceof Error ? error.message : '연결 테스트 실패');
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async (marketplace: MarketplaceId) => {
    try {
      await marketplaceApi('/api/marketplace/credentials/', { marketplace }, 'DELETE');
      await refresh();
      setMessage(`${LABELS[marketplace]} 연결을 해제했습니다.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '연결 해제 실패');
    }
  };

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold">외부 서비스 연동 설정</h2>
        <p className="text-sm text-gray-600 mt-1">
          로그인한 뒤에만 인증정보를 저장하고 조회할 수 있습니다. 입력 후에는 평문으로 다시 표시되지 않습니다.
        </p>
      </div>
      {message && <div className="rounded bg-blue-50 text-blue-800 px-4 py-3 text-sm">{message}</div>}
      <div className="rounded-lg border bg-white p-4 shadow-sm space-y-2">
        {loggedIn ? (
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm">로그인됨 · 권한 {role === 'marketplace' ? '수집' : '조회 전용'}</div>
            <button className="rounded border px-3 py-2 text-sm" onClick={logout} disabled={busy !== null}>로그아웃</button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <input
              className="rounded border px-3 py-2 text-sm"
              type="password"
              autoComplete="off"
              placeholder="운영자 비밀번호"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button className="rounded bg-blue-600 px-3 py-2 text-white text-sm" onClick={login} disabled={busy !== null}>
              로그인
            </button>
          </div>
        )}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {cards.map((marketplace) => {
          const state = states[marketplace];
          const cred = stored[marketplace];
          const status = cred ? state?.status || 'disconnected' : 'disconnected';
          return (
            <div key={marketplace} className="rounded-lg border bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold">{LABELS[marketplace]}</h3>
                <span className="text-sm">{STATUS_LABEL[status]}</span>
              </div>
              <dl className="text-sm text-gray-600 space-y-1 mb-3">
                <div>마지막 연결 테스트: {state?.lastTestAt ? new Date(state.lastTestAt).toLocaleString() : '-'}</div>
                <div>마지막 정상 수집: {state?.lastSuccessSyncAt ? new Date(state.lastSuccessSyncAt).toLocaleString() : '-'}</div>
                <div>인증 오류: {state?.authError ? '있음' : '없음'}</div>
                {cred && (
                  <div>
                    저장된 값:{' '}
                    {Object.entries(cred.masked)
                      .filter(([, value]) => value)
                      .map(([key, value]) => `${key}=${value}`)
                      .join(', ') || '-'}
                  </div>
                )}
                {state?.lastError && <div className="text-red-600">{state.lastError}</div>}
              </dl>
              {marketplace === 'zigzag' ? (
                <div className="space-y-2">
                  <p className="text-sm text-gray-700">
                    지그재그 키는 브라우저에 저장하지 않습니다. 이 PC의 <code>.env.local</code>에
                    ZIGZAG_ACCESS_KEY, ZIGZAG_SECRET_KEY, ZIGZAG_API_URL만 둡니다.
                  </p>
                  <button
                    className="rounded bg-emerald-600 px-3 py-2 text-white text-sm"
                    onClick={() => test(marketplace)}
                    disabled={busy !== null}
                  >
                    연결 테스트
                  </button>
                </div>
              ) : editing === marketplace ? (
                <div className="space-y-2">
                  {FIELDS[marketplace].map((field) => (
                    <label key={field.key} className="block text-sm">
                      <span className="text-gray-700">{field.label}</span>
                      <input
                        className="mt-1 w-full rounded border px-3 py-2"
                        type={field.secret ? 'password' : 'text'}
                        autoComplete="off"
                        value={String(form[field.key] || '')}
                        onChange={(event) => setForm((prev) => ({ ...prev, [field.key]: event.target.value }))}
                      />
                    </label>
                  ))}
                  <div className="flex gap-2 pt-2">
                    <button
                      className="rounded bg-blue-600 px-3 py-2 text-white text-sm"
                      onClick={() => save(marketplace)}
                      disabled={busy !== null}
                    >
                      저장
                    </button>
                    <button className="rounded border px-3 py-2 text-sm" onClick={() => setEditing(null)}>
                      취소
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button className="rounded border px-3 py-2 text-sm" onClick={() => startEdit(marketplace)}>
                    인증정보 수정
                  </button>
                  <button
                    className="rounded bg-emerald-600 px-3 py-2 text-white text-sm"
                    onClick={() => test(marketplace)}
                    disabled={busy !== null}
                  >
                    연결 테스트
                  </button>
                  <button className="rounded bg-gray-600 px-3 py-2 text-white text-sm" onClick={() => disconnect(marketplace)}>
                    연결 해제
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
