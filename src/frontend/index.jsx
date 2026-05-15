import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  Heading,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const formatTs = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('vi-VN');
};

const App = () => {
  const context = useProductContext();
  const accountId = context?.accountId;
  const issueKey = context?.extension?.issue?.key;

  const [items, setItems] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState(null);

  const resetAndBootstrap = useCallback(async () => {
    if (!issueKey || !accountId) return;
    setLoading(true);
    setError(null);
    setItems([]);
    setNextCursor(null);
    try {
      const { logs, nextCursor: c } = await invoke('logViewAndFetchFirstPage', {
        issueKey,
        accountId,
      });
      setItems(logs || []);
      setNextCursor(c);
    } catch (e) {
      setError(e?.message ?? 'Không tải được lịch sử.');
    } finally {
      setLoading(false);
    }
  }, [issueKey, accountId]);

  useEffect(() => {
    if (!context) return;
    if (!issueKey || !accountId) {
      setLoading(false);
      setError('Không có issue hoặc account trong context.');
      return;
    }
    resetAndBootstrap();
  }, [context, issueKey, accountId, resetAndBootstrap]);

  const handleLoadMore = async () => {
    if (!issueKey || !nextCursor) return;
    setLoadingMore(true);
    setError(null);
    try {
      const { logs, nextCursor: c } = await invoke('listViewLogsPage', {
        issueKey,
        cursor: nextCursor,
      });
      setItems((prev) => [...prev, ...(logs || [])]);
      setNextCursor(c);
    } catch (e) {
      setError(e?.message ?? 'Không tải thêm được.');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleClear = async () => {
    if (!issueKey) return;
    setClearing(true);
    setError(null);
    try {
      await invoke('clearViewLogs', { issueKey });
      await resetAndBootstrap();
    } catch (e) {
      setError(e?.message ?? 'Không xóa được lịch sử.');
    } finally {
      setClearing(false);
    }
  };

  if (!context || loading) {
    return (
      <Stack space="space.200">
        <Spinner label="Đang tải" />
      </Stack>
    );
  }

  if (!issueKey || !accountId) {
    return (
      <SectionMessage appearance="error" title="Thiếu ngữ cảnh">
        <Text>Cần mở panel trên một issue Jira và đăng nhập để ghi lịch sử xem.</Text>
      </SectionMessage>
    );
  }

  return (
    <Stack space="space.200">
      {error ? (
        <SectionMessage appearance="error" title="Lỗi">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}

      {items.length === 0 ? (
        <Text>Chưa có bản ghi (hoặc query chưa kịp nhất quán sau khi ghi — thử đóng/mở lại).</Text>
      ) : (
        <Stack space="space.100">
          {items.map((row) => (
            <Stack key={row.key} space="space.050">
              <Text weight="bold">{formatTs(row.timestamp)}</Text>
              <Text>
                <Text weight="semibold">accountId:</Text> {row.accountId || '—'}
              </Text>
            </Stack>
          ))}
        </Stack>
      )}

      <Stack space="space.100">
        {nextCursor ? (
          <Button appearance="default" onClick={handleLoadMore} isDisabled={loadingMore}>
            {loadingMore ? 'Đang tải…' : 'Xem thêm'}
          </Button>
        ) : (
          <Text size="small">Hết dữ liệu (không còn nextCursor).</Text>
        )}
        <Button appearance="danger" onClick={handleClear} isDisabled={clearing}>
          {clearing ? 'Đang xóa…' : 'Xóa lịch sử'}
        </Button>
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
