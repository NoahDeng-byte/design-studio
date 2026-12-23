import fs from 'node:fs';
import { execFile } from 'node:child_process';

/**
 * Run a spec's native check-tokens.js script against a target file or directory.
 */
export function runTokenCheck(spec, targetPath) {
  if (!spec) {
    return Promise.resolve({
      supported: false,
      ok: true,
      issueCount: 0,
      issues: [],
      summary: '未选定设计规范',
      rawOutput: '',
    });
  }

  if (!spec.hasCheckTokens || !spec.checkTokensPath) {
    return Promise.resolve({
      supported: false,
      ok: true,
      issueCount: 0,
      issues: [],
      summary: '当前规范暂未附带自动体检脚本',
      rawOutput: '',
    });
  }

  if (!targetPath || !fs.existsSync(targetPath)) {
    return Promise.resolve({
      supported: true,
      ok: true,
      issueCount: 0,
      issues: [],
      summary: '暂无待检查的页面文件',
      rawOutput: '',
    });
  }

  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [spec.checkTokensPath, targetPath],
      { timeout: 10000, maxBuffer: 1024 * 1024 },
      (err, stdout = '', stderr = '') => {
        const rawOutput = `${stdout}${stderr ? '\n' + stderr : ''}`.trim();
        const exitCode = err && typeof err.code === 'number' ? err.code : 0;
        const issues = [];

        for (const line of stdout.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const match = trimmed.match(/^(.+?):(\d+)\s{2,}(.+)$/);
          if (match) {
            issues.push({
              file: match[1],
              line: Number(match[2]),
              message: match[3],
            });
          }
        }

        if (exitCode === 0 && issues.length === 0) {
          resolve({
            supported: true,
            ok: true,
            issueCount: 0,
            issues: [],
            summary: '规范通过',
            rawOutput,
          });
          return;
        }

        if (exitCode === 2) {
          resolve({
            supported: true,
            ok: false,
            issueCount: 1,
            issues: [{ file: targetPath, line: 0, message: rawOutput || '检查脚本执行异常' }],
            summary: '体检执行失败',
            rawOutput,
          });
          return;
        }

        const issueCount = issues.length || 1;
        resolve({
          supported: true,
          ok: false,
          issueCount,
          issues,
          summary: `发现 ${issueCount} 处越界`,
          rawOutput,
        });
      },
    );
  });
}
