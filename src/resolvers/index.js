import Resolver from '@forge/resolver';
import { kvs, WhereConditions } from '@forge/kvs';

const resolver = new Resolver();

const PAGE_SIZE = 5;

/** Lex-order token (18 chữ số, không có ':') để query ascending = thời gian giảm dần (mới nhất trước). */
const LEX = 10n ** 18n - 1n;

const viewLogPrefix = (issueKey) => `view-log:${issueKey}:`;

const buildSortToken = () => {
  const raw = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));
  return (LEX - raw).toString().padStart(18, '0');
};

/**
 * Key: view-log:{issueKey}:{timestamp}:{accountId}
 * — `timestamp` là token sắp xếp (mã hóa từ thời điểm), không dùng ISO trong key để tránh ':' và để
 *   beginsWith + thứ tự key tăng dần khớp "5 log gần nhất" + nextCursor.
 * — Thời điểm hiển thị: value.viewedAt (ISO).
 */
const buildViewLogKey = (issueKey, accountId) => {
  const token = buildSortToken();
  return {
    key: `view-log:${issueKey}:${token}:${accountId}`,
    sortToken: token,
  };
};

/** Bản ghi cũ (ISO trong key): vẫn parse được để hiển thị. */
const parseLegacyIsoKey = (fullKey, issueKey) => {
  const prefix = viewLogPrefix(issueKey);
  if (!fullKey.startsWith(prefix)) return null;
  const rest = fullKey.slice(prefix.length);
  const m = rest.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z):(.+)$/);
  if (!m) return null;
  return { timestamp: m[1], accountId: m[2] };
};

const parseTokenKey = (fullKey, issueKey) => {
  const prefix = viewLogPrefix(issueKey);
  if (!fullKey.startsWith(prefix)) return null;
  const rest = fullKey.slice(prefix.length);
  const m = rest.match(/^(\d{18}):(.+)$/);
  if (!m) return null;
  return { sortToken: m[1], accountId: m[2] };
};

const runQueryPage = async (issueKey, cursor) => {
  let builder = kvs
    .query()
    .where('key', WhereConditions.beginsWith(viewLogPrefix(issueKey)))
    .limit(PAGE_SIZE);

  if (cursor) {
    builder = builder.cursor(cursor);
  }

  const { results, nextCursor } = await builder.getMany();
  const logs = (results || []).map((entry) => {
    const v = entry.value ?? {};
    const tokenParsed = parseTokenKey(entry.key, issueKey);
    const legacy = parseLegacyIsoKey(entry.key, issueKey);
    return {
      key: entry.key,
      timestamp: v.viewedAt ?? legacy?.timestamp ?? '',
      accountId: v.accountId ?? tokenParsed?.accountId ?? legacy?.accountId ?? '',
      value: v,
    };
  });

  return { logs, nextCursor: nextCursor ?? null };
};

resolver.define('logViewAndFetchFirstPage', async ({ payload }) => {
  const { issueKey, accountId } = payload || {};
  if (!issueKey || !accountId) {
    throw new Error('Thiếu issueKey hoặc accountId.');
  }

  const viewedAt = new Date().toISOString();
  const { key } = buildViewLogKey(issueKey, accountId);
  await kvs.set(key, { viewedAt, accountId });

  return runQueryPage(issueKey, undefined);
});

resolver.define('listViewLogsPage', async ({ payload }) => {
  const { issueKey, cursor } = payload || {};
  if (!issueKey) {
    throw new Error('Thiếu issueKey.');
  }
  return runQueryPage(issueKey, cursor || undefined);
});

resolver.define('clearViewLogs', async ({ payload }) => {
  const { issueKey } = payload || {};
  if (!issueKey) {
    throw new Error('Thiếu issueKey.');
  }

  const keys = [];
  let cursor;
  do {
    let q = kvs
      .query()
      .where('key', WhereConditions.beginsWith(viewLogPrefix(issueKey)))
      .limit(20);

    if (cursor) {
      q = q.cursor(cursor);
    }

    const { results, nextCursor } = await q.getMany();
    for (const row of results || []) {
      keys.push(row.key);
    }
    cursor = nextCursor ?? undefined;
  } while (cursor);

  for (const key of keys) {
    await kvs.delete(key);
  }

  return { deleted: keys.length };
});

export const handler = resolver.getDefinitions();
