// 엔진 어댑터 공용 실행부 — spawn·stdin 전달·타임아웃·실패 분류 (TECH-SPEC §1.4·§1.13).
//
// 두 어댑터(codex/claude)가 다른 것은 **argv와 결과 수취 방식**뿐이므로 그 둘만 각자 갖고,
// 나머지(프로세스 실행·본문 stdin 파이프·실패 분류)는 여기 한 곳에 둔다.
//
// 테스트는 실제 CLI 대신 **가짜 실행 스크립트**를 spawn한다(§1.12-2) — 실구독을 소모하지
// 않기 위해 `spawnImpl`을 주입 가능하게 열어 둔다.

import { winSpawn, WIN_NOT_FOUND_EXIT_CODE } from '@bibliomind/shared/winSpawn';

/** 한도 소진 안내 문구 — 두 엔진의 표현을 함께 본다(대소문자 무시). */
const RATE_LIMIT_RE = /rate[ _-]?limit|usage limit|quota exceeded|too many requests|사용량 한도|한도에 도달|429/i;

/**
 * CLI를 실행하고 프롬프트를 stdin으로 흘려 넣는다.
 * @param {object} req
 * @param {string} req.bin
 * @param {string[]} req.args
 * @param {string} req.input stdin으로 보낼 본문(절대 argv로 넘기지 않는다 — cmd 8,191자 한계)
 * @param {string} req.cwd
 * @param {number} req.timeoutMs
 * @param {Function} [req.spawnImpl] 테스트 주입용
 * @returns {Promise<{ code: number|null, stdout: string, stderr: string, timedOut: boolean, spawnError: Error|null }>}
 */
export function runCli({ bin, args, input, cwd, timeoutMs, spawnImpl = winSpawn }) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawnImpl(bin, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (err) {
      resolve({ code: null, stdout: '', stderr: '', timedOut: false, spawnError: err });
      return;
    }
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let spawnError = null;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    child.stdout?.on('data', (d) => { stdout += d; });
    child.stderr?.on('data', (d) => { stderr += d; });
    child.on('error', (err) => { spawnError = err; });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut, spawnError });
    });

    // stdin이 이미 닫혔거나 대상이 즉시 죽으면 EPIPE가 난다 — 실행 실패로 환원하고 throw하지 않는다.
    child.stdin?.on('error', () => {});
    child.stdin?.end(input, 'utf8');
  });
}

/**
 * 실행 결과를 실패 종류로 분류한다 (§1.4 실패 분류).
 * `bad_output`은 여기서 판정하지 않는다 — 파싱·검증 단계의 몫이다.
 * @param {{ code: number|null, stdout: string, stderr: string, timedOut: boolean, spawnError: Error|null }} r
 * @returns {{ kind: 'timeout'|'rate_limit'|'crash'|'not_installed', summary: string } | null} null = 성공
 */
export function classifyFailure(r) {
  const blob = `${r.stdout}\n${r.stderr}`;

  // 한도는 종료 코드보다 먼저 본다 — 0으로 끝나면서 안내 문구만 뱉는 경우가 있다.
  if (RATE_LIMIT_RE.test(blob)) {
    return { kind: 'rate_limit', summary: '엔진 사용량 한도에 걸렸습니다.' };
  }
  if (r.timedOut) {
    return { kind: 'timeout', summary: '엔진이 제한 시간 안에 응답하지 않았습니다.' };
  }
  // 비-Windows는 spawn ENOENT, Windows는 cmd /c 경유라 종료 코드 9009로 나타난다(§1.13-1).
  if (r.spawnError?.code === 'ENOENT' || r.code === WIN_NOT_FOUND_EXIT_CODE) {
    return { kind: 'not_installed', summary: 'CLI가 설치되어 있지 않습니다.' };
  }
  if (r.spawnError) {
    return { kind: 'crash', summary: `엔진 실행 실패: ${r.spawnError.message}` };
  }
  if (r.code !== 0) {
    const tail = r.stderr.trim().slice(-200) || r.stdout.trim().slice(-200);
    return { kind: 'crash', summary: `엔진이 종료 코드 ${r.code}로 끝났습니다${tail ? ` — ${tail}` : ''}` };
  }
  return null;
}

export { RATE_LIMIT_RE };
