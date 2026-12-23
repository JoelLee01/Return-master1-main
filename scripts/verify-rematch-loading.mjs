/**
 * 재매칭과 기타 동작이 전역 '처리 중'을 남기지 않는지 확인한다.
 * React/DOM 없이 page.tsx 저장 경로와 제어 흐름을 검사한다.
 */
import fs from 'node:fs';
import path from 'node:path';

const pagePath = path.join(process.cwd(), 'src/app/page.tsx');
const source = fs.readFileSync(pagePath, 'utf8');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function sliceBetween(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert(start >= 0, `missing marker: ${startMarker}`);
  assert(end > start, `missing end marker: ${endMarker}`);
  return source.slice(start, end);
}

const productMatch = sliceBetween(
  'const handleProductMatch =',
  'return ('
);
assert(!productMatch.includes('setLoading'), 'handleProductMatch must not use global loading');
assert(productMatch.includes('persistAfterUiUpdate'), 'handleProductMatch must persist after UI update');
assert(productMatch.includes('setShowProductMatchModal(false)'), 'handleProductMatch must close the modal');

const refresh = sliceBetween('const handleRefresh =', 'const getIndividualItems');
assert(refresh.includes('finally'), 'handleRefresh must clear loading in finally');
assert(!refresh.includes('setTimeout'), 'handleRefresh must not keep loading with a delay');
assert(refresh.includes('setLoading(false)'), 'handleRefresh must clear loading');

const manualRematch = sliceBetween('const handleManualRematch =', 'const [selectedProductForMatch');
assert(!manualRematch.includes('setLoading'), 'manual rematch must not use global loading');
assert(manualRematch.includes('persistAfterUiUpdate'), 'manual rematch must persist safely');

const deleteSelected = sliceBetween('const handleDeleteSelected =', 'const handleOpenManualRematchForPending');
assert(!deleteSelected.includes('setLoading'), 'delete must not use global loading');
assert(!deleteSelected.includes('setTimeout'), 'delete must not wait on an artificial delay');

assert(
  !source.includes("localStorage.setItem('pendingReturns', JSON.stringify"),
  'pending returns must not be written with raw JSON.stringify'
);
assert(
  !source.includes("localStorage.setItem('completedReturns', JSON.stringify"),
  'completed returns must not be written with raw JSON.stringify'
);

function createMatcher({ persistThrows = false } = {}) {
  let globalLoading = false;
  let modalOpen = true;
  let message = '';
  let completed = [{ id: 'c1', barcode: 'OLD', purchaseName: '이전상품' }];
  let otherButtonsDisabled = false;

  const match = (barcode) => {
    // 수정 후: 전역 loading을 켜지 않는다.
    otherButtonsDisabled = globalLoading;
    try {
      completed = completed.map((item) =>
        item.id === 'c1' ? { ...item, barcode, purchaseName: '새상품' } : item
      );
      modalOpen = false;
      message = '매칭되었습니다.';
      try {
        if (persistThrows) {
          const error = new Error('QuotaExceededError');
          error.name = 'QuotaExceededError';
          throw error;
        }
      } catch (persistError) {
        message = `매칭되었습니다. (화면 반영은 완료되었으나 저장에 실패했습니다: ${persistError.message})`;
      }
      return { ok: true };
    } catch (error) {
      message = `오류: ${error.message}`;
      modalOpen = false;
      return { ok: false };
    }
  };

  return {
    match,
    getState: () => ({
      globalLoading,
      otherButtonsDisabled,
      modalOpen,
      message,
      barcode: completed[0].barcode,
    }),
    matchLegacyBuggy: () => {
      globalLoading = true;
      otherButtonsDisabled = true;
      completed = [{ id: 'c1', barcode: 'NEW', purchaseName: '새상품' }];
      if (persistThrows) {
        // 저장 예외 후 setLoading(false)에 도달하지 못함
        return;
      }
      globalLoading = false;
      otherButtonsDisabled = false;
    },
  };
}

{
  const matcher = createMatcher();
  matcher.match('NEW-1');
  const state = matcher.getState();
  assert(state.barcode === 'NEW-1', 'A: rematch applied');
  assert(state.globalLoading === false, 'A: global loading stays off');
  assert(state.otherButtonsDisabled === false, 'A: other buttons stay usable');
  assert(state.modalOpen === false, 'A: modal closed');
}

{
  const matcher = createMatcher({ persistThrows: true });
  matcher.match('NEW-2');
  const state = matcher.getState();
  assert(state.barcode === 'NEW-2', 'B: rematch applied even if save fails');
  assert(state.globalLoading === false, 'B: save failure does not leave 처리 중');
  assert(state.otherButtonsDisabled === false, 'B: buttons stay usable after save failure');
  assert(state.message.includes('저장에 실패'), 'B: save failure is reported');
}

{
  const matcher = createMatcher({ persistThrows: true });
  matcher.matchLegacyBuggy();
  const state = matcher.getState();
  assert(state.globalLoading === true, 'legacy: save failure leaves 처리 중');
  assert(state.otherButtonsDisabled === true, 'legacy: buttons stay locked');
}

console.log('Rematch loading scenarios passed.');
