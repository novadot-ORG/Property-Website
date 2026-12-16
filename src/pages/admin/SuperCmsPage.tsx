import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, RefreshCw } from 'lucide-react';
import { adminApi, getAdminToken, type SuperCmsPage as SuperCmsPageType } from '@/services/api/admin.api';
import { PageHead } from '@/components/common/PageHead';
import { formatDateTimeDdMmYyyy } from '@/utils/date';
import { Badge } from '@/components/ui/Badge';

const fieldLabelClass = 'text-[11px] font-medium uppercase tracking-wider text-[#5B4632]';
const fieldInputClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]';

export function SuperCmsPage() {
  const navigate = useNavigate();
  const [pages, setPages] = useState<SuperCmsPageType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState({ slug: '', title: '', status: 'draft', content: '{\n  "sections": []\n}' });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{ id: string; message: string } | null>(null);

  const loadPages = useCallback(async () => {
    const res = await adminApi.getSuperCms();
    setPages(res.pages);
  }, []);

  useEffect(() => {
    if (!getAdminToken()) {
      navigate('/admin/super', { replace: true });
      return;
    }
    let cancelled = false;
    adminApi
      .me()
      .then(async (res) => {
        const isSuper = res.user.roles.some((r) => r.scope === 'super');
        if (!isSuper) {
          navigate('/admin/super', { replace: true });
          return;
        }
        try {
          await loadPages();
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load CMS pages.');
        }
      })
      .catch(() => {
        if (!cancelled) navigate('/admin/super', { replace: true });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadPages, navigate]);

  const handleDelete = async (page: SuperCmsPageType) => {
    setDeletingId(page.id);
    try {
      await adminApi.deleteSuperCms(page.id);
      setConfirmingDeleteId(null);
      setDeleteError(null);
      await loadPages();
      setBanner(`CMS page deleted: /${page.slug}.`);
      setError(null);
    } catch (err) {
      setDeleteError({ id: page.id, message: err instanceof Error ? err.message : 'Failed to delete CMS page.' });
    } finally {
      setDeletingId(null);
    }
  };

  const startEdit = (page: SuperCmsPageType) => {
    let contentText = page.content_json;
    try {
      contentText = JSON.stringify(JSON.parse(page.content_json), null, 2);
    } catch {
      contentText = page.content_json;
    }
    setDraft({ slug: page.slug, title: page.title, status: page.status, content: contentText });
    setFormError(null);
    setShowForm(true);
  };

  const handleSave = async () => {
    const slug = draft.slug.trim().toLowerCase().replace(/\s+/g, '-');
    const title = draft.title.trim();
    if (!slug || !title) {
      setFormError('Slug and title are required.');
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(draft.content);
    } catch {
      setFormError('Content must be valid JSON.');
      return;
    }
    setSaving(true);
    try {
      await adminApi.saveSuperCms({ slug, title, content_json: parsed, status: draft.status });
      setDraft({ slug: '', title: '', status: 'draft', content: '{\n  "sections": []\n}' });
      setFormError(null);
      setShowForm(false);
      await loadPages();
      setBanner(`CMS page saved: ${slug} (${draft.status}).`);
      setError(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save CMS page.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Marketing CMS — Super Admin" description="Website content pages" />
        Loading CMS pages…
      </div>
    );
  }

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Marketing CMS — Super Admin" description="Website content pages" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#5B4632]">Saving with an existing slug updates that page.</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => loadPages().catch(() => {})}
              className="inline-flex items-center gap-2 rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm((v) => !v);
                setFormError(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-[#241B13] px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] hover:bg-[#5B4632]"
            >
              <Plus className="h-3.5 w-3.5" /> New Page
            </button>
          </div>
        </div>

        {banner && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
            {banner}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        {showForm && (
          <div className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className={fieldLabelClass}>
                Slug
                <input
                  type="text"
                  autoFocus
                  value={draft.slug}
                  onChange={(e) => setDraft((d) => ({ ...d, slug: e.target.value }))}
                  placeholder="e.g. spring-offer"
                  className={fieldInputClass + ' font-mono'}
                />
              </label>
              <label className={fieldLabelClass}>
                Title
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                  placeholder="Page title"
                  className={fieldInputClass}
                />
              </label>
              <label className={fieldLabelClass}>
                Status
                <select
                  value={draft.status}
                  onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 text-sm text-[#241B13]"
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
              </label>
            </div>
            <label className={fieldLabelClass + ' mt-3 block'}>
              Content (JSON)
              <textarea
                value={draft.content}
                onChange={(e) => setDraft((d) => ({ ...d, content: e.target.value }))}
                rows={8}
                spellCheck={false}
                className="mt-1 w-full rounded-xl border border-[#EAE0D0] bg-white px-3 py-2 font-mono text-xs text-[#241B13]"
              />
            </label>
            {formError && (
              <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">
                {formError}
              </p>
            )}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Page'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setFormError(null);
                }}
                className="rounded-lg border border-[#EAE0D0] bg-white px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          {pages.length === 0 ? (
            <p className="text-xs text-[#5B4632]">
              No CMS pages yet. Use “+ New Page” to create the first one.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EAE0D0] text-[11px] uppercase tracking-wider text-[#5B4632]">
                    <th className="py-3 pr-4">Slug</th>
                    <th className="py-3 pr-4">Title</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 pr-4">Updated</th>
                    <th className="py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0D0]/60">
                  {pages.map((page) => (
                    <tr key={page.id} className="hover:bg-[#FAF6EE]/60">
                      <td className="py-3 pr-4 font-mono text-xs text-[#241B13]">/{page.slug}</td>
                      <td className="py-3 pr-4 font-medium text-[#241B13]">{page.title}</td>
                      <td className="py-3 pr-4">
                        <Badge tone={page.status === 'published' ? 'gold' : 'charcoal'}>{page.status}</Badge>
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-xs text-[#5B4632]">
                        {formatDateTimeDdMmYyyy(page.updated_at)}
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          {confirmingDeleteId !== page.id && (
                            <button
                              type="button"
                              onClick={() => startEdit(page)}
                              className="rounded-lg border border-[#EAE0D0] bg-[#FAF6EE] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                            >
                              Edit
                            </button>
                          )}
                          {confirmingDeleteId === page.id ? (
                            <>
                              <button
                                type="button"
                                disabled={deletingId === page.id}
                                onClick={() => handleDelete(page)}
                                className="rounded-lg bg-red-700 whitespace-nowrap px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-white disabled:opacity-50"
                              >
                                {deletingId === page.id ? 'Deleting…' : 'Yes, Delete'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmingDeleteId(null);
                                  setDeleteError(null);
                                }}
                                className="rounded-lg border border-[#EAE0D0] bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
                              >
                                Keep
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setConfirmingDeleteId(page.id);
                              }}
                              aria-label={`Delete CMS page ${page.slug}`}
                              title="Delete page"
                              className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-red-700 hover:border-red-700"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                        {deleteError?.id === page.id && (
                          <p role="alert" className="mt-1 max-w-[240px] text-[10px] font-medium text-red-700">
                            {deleteError.message}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
