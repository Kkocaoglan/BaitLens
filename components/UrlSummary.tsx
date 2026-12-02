// components/UrlSummary.tsx
'use client';

import React from 'react';
import { BrandMatch, UrlFinding, UsomEntry } from '@/lib/types';
import { ConfusableBox } from '@/components/ConfusableBox';
import { useT } from '@/lib/i18n';

function formatUsomDate(rawDate: string): string {
  const match = rawDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match && match[1] && match[2] && match[3]) {
    return `${match[3]}.${match[2]}.${match[1]}`;
  }
  return rawDate.trim();
}

export interface UrlSummaryProps {
  urls: UrlFinding[];
}

function buildSteps(finding: UrlFinding): string[] {
  const steps: string[] = [];
  const raw = finding.redirectChain.length > 0 ? finding.redirectChain : [finding.input];

  for (const step of raw) {
    if (step && steps[steps.length - 1] !== step) {
      steps.push(step);
    }
  }
  if (finding.finalUrl && steps[steps.length - 1] !== finding.finalUrl) {
    steps.push(finding.finalUrl);
  }
  return steps;
}

export function UrlSummary({ urls }: UrlSummaryProps) {
  const t = useT();

  const formatBrandMatchText = (
    brand: BrandMatch,
    finding: UrlFinding,
    isUserContent: boolean
  ): string => {
    const actualDomain = finding.registrableDomain || finding.hostname;
    switch (brand.kind) {
      case 'typosquat':
        return t('urlSummary.brandMatch.typosquat', {
          a: actualDomain,
          b: brand.officialDomain,
          count: brand.distance,
        });
      case 'homoglyph':
        return t('urlSummary.brandMatch.homoglyph', {
          a: actualDomain,
          b: brand.officialDomain,
        });
      case 'subdomain':
        return t('urlSummary.brandMatch.subdomain', { a: actualDomain });
      case 'keyword':
        return t('urlSummary.brandMatch.keyword', {
          a: isUserContent ? finding.hostname || actualDomain : actualDomain,
        });
      case 'exact_official':
        return t('urlSummary.officialDomain');
    }
  };

  return (
    <section aria-labelledby="url-summary-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 id="url-summary-heading" className="text-base font-semibold text-ink">
          {t('urlSummary.title')}
        </h3>
        <span className="font-mono text-xs font-medium text-muted">
          {t('urlSummary.linkCount', { count: urls.length })}
        </span>
      </div>

      {urls.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted">
          {t('urlSummary.empty')}
        </p>
      ) : (
        <div className="space-y-3">
          {urls.map((finding, index) => {
            const chain = buildSteps(finding);
            const brand = finding.matchedBrand;
            const isUserContent = Boolean(
              finding.isUserContentHost ||
                finding.signals.some((s) => s.id === 'domain.user_content_host')
            );

            return (
              <div
                key={`${finding.input}-${index}`}
                className="rounded-xl border border-line bg-surface p-4 space-y-3"
              >
                {/* Başlık & Marka eşleşmesi */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-muted">{t('urlSummary.enteredLink')}</p>
                    <p className="mt-0.5 font-mono text-xs font-semibold text-ink break-all sm:text-sm">
                      {finding.input}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {finding.origin === 'qr' && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-muted">
                        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <rect x="3" y="3" width="7" height="7" rx="1" />
                          <rect x="14" y="3" width="7" height="7" rx="1" />
                          <rect x="3" y="14" width="7" height="7" rx="1" />
                          <path d="M14 14h3v3h-3zM21 14v.01M14 21v.01M21 21v.01M17.5 17.5h.01" strokeLinecap="round" />
                        </svg>
                        <span>{t('urlSummary.qrFrom')}</span>
                      </span>
                    )}

                    {finding.usom && finding.usom.checked && finding.usom.listed && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-risk-high/40 bg-risk-high-surface px-2.5 py-1 text-xs font-bold text-risk-high">
                        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                          <path d="M12 9v4M12 16.5v.01" strokeLinecap="round" />
                          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span>
                          {t('urlSummary.usom.listed')}
                          {(() => {
                            const entry: UsomEntry | undefined = finding.usom.entries[0];
                            const descTitle = entry?.descTitle || t('urlSummary.usom.defaultTitle');
                            const datePart = entry?.date ? ` · ${formatUsomDate(entry.date)}` : '';
                            return `${descTitle}${datePart}`;
                          })()}
                        </span>
                      </span>
                    )}

                    {finding.usom && finding.usom.checked && !finding.usom.listed && (
                      <span className="inline-flex items-center rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-muted">
                        {t('urlSummary.usom.notListed')}
                      </span>
                    )}

                    {finding.usom && !finding.usom.checked && (
                      <span className="inline-flex items-center rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-muted">
                        {t('urlSummary.usom.failed')}
                      </span>
                    )}

                    {finding.isShortener && (
                      <span className="inline-flex items-center rounded-full border border-risk-suspicious/40 bg-risk-suspicious-surface px-2.5 py-1 text-xs font-semibold text-risk-suspicious">
                        {t('urlSummary.shortener')}
                      </span>
                    )}

                    {isUserContent && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-risk-suspicious/40 bg-risk-suspicious-surface px-2.5 py-1 text-xs font-semibold text-risk-suspicious">
                        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" strokeLinecap="round" strokeLinejoin="round" />
                          <line x1="12" y1="9" x2="12" y2="13" strokeLinecap="round" />
                          <line x1="12" y1="17" x2="12.01" y2="17" strokeLinecap="round" />
                        </svg>
                        <span>{t('urlSummary.userContent')}</span>
                      </span>
                    )}

                    {brand && brand.kind === 'exact_official' && !isUserContent && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-risk-low/40 bg-risk-low-surface px-2.5 py-1 text-xs font-bold text-risk-low">
                        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                          <polyline points="20 6 9 17 4 12" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span>{t('urlSummary.officialDomain')}</span>
                      </span>
                    )}

                    {brand && brand.kind !== 'exact_official' && (
                      <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-risk-high/40 bg-risk-high-surface px-2.5 py-1 text-xs font-bold text-risk-high break-words">
                        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                          <circle cx="12" cy="12" r="10" />
                          <line x1="15" y1="9" x2="9" y2="15" strokeLinecap="round" />
                          <line x1="9" y1="9" x2="15" y2="15" strokeLinecap="round" />
                        </svg>
                        <span>{formatBrandMatchText(brand, finding, isUserContent)}</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Kullanıcı içeriği / ücretsiz barındırma uyarısı */}
                {isUserContent && (
                  <p className="rounded-lg border border-risk-suspicious/40 bg-risk-suspicious-surface px-3 py-2 text-xs leading-relaxed text-risk-suspicious">
                    <strong>{t('urlSummary.userContentNoteLabel')}</strong>{' '}
                    {t('urlSummary.userContentNote', {
                      domain: finding.registrableDomain || finding.hostname,
                    })}
                  </p>
                )}

                {/* Son hedef URL */}
                {finding.finalUrl && (
                  <div>
                    <p className="text-xs font-medium text-muted">{t('urlSummary.finalUrl')}</p>
                    <p className="mt-0.5 font-mono text-xs text-ink break-all">
                      {finding.finalUrl}
                    </p>
                  </div>
                )}

                {/* Yönlendirme zinciri */}
                {chain.length > 1 && (
                  <div>
                    <p className="text-xs font-medium text-muted">{t('urlSummary.redirectChain')}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {chain.map((stepUrl, stepIdx) => (
                        <React.Fragment key={`${stepUrl}-${stepIdx}`}>
                          <span className="max-w-full rounded-lg border border-line bg-card px-2.5 py-1 font-mono text-xs text-ink break-all">
                            {stepUrl}
                          </span>
                          {stepIdx < chain.length - 1 && (
                            <svg
                              className="h-4 w-4 shrink-0 text-muted"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              aria-hidden="true"
                            >
                              <line x1="5" y1="12" x2="19" y2="12" strokeLinecap="round" />
                              <polyline points="12 5 19 12 12 19" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                )}

                {/* Hedef sayfa incelemesi (yalnızca metin) */}
                {finding.landing && finding.landing.fetched && (
                  <div className="space-y-1.5 rounded-lg border border-line bg-card px-3 py-2.5 text-xs">
                    <p className="font-semibold text-ink">
                      {t('urlSummary.landing.title')}
                    </p>
                    {finding.landing.title && (
                      <p className="break-words">
                        <span className="text-muted">{t('urlSummary.landing.pageTitle')}</span>
                        <span className="text-ink">{finding.landing.title}</span>
                      </p>
                    )}
                    <p>
                      <span className="text-muted">{t('urlSummary.landing.passwordField')}</span>
                      <span
                        className={
                          finding.landing.passwordFields > 0
                            ? 'font-semibold text-risk-suspicious'
                            : 'text-ink'
                        }
                      >
                        {finding.landing.passwordFields > 0
                          ? t('urlSummary.landing.present', { count: finding.landing.passwordFields })
                          : t('urlSummary.landing.absent')}
                      </span>
                    </p>
                    <p>
                      <span className="text-muted">{t('urlSummary.landing.cardField')}</span>
                      <span
                        className={
                          finding.landing.cardFields > 0
                            ? 'font-semibold text-risk-suspicious'
                            : 'text-ink'
                        }
                      >
                        {finding.landing.cardFields > 0
                          ? t('urlSummary.landing.present', { count: finding.landing.cardFields })
                          : t('urlSummary.landing.absent')}
                      </span>
                    </p>
                    <p className="break-words">
                      <span className="text-muted">{t('urlSummary.landing.externalForm')}</span>
                      {(() => {
                        const externalHosts = Array.from(
                          new Set(
                            finding.landing.forms
                              .filter((form) => form.external)
                              .map((form) => {
                                try {
                                  return new URL(form.action).hostname.toLowerCase();
                                } catch {
                                  return form.action ? form.action : '';
                                }
                              })
                              .filter(Boolean)
                          )
                        );
                        return externalHosts.length > 0 ? (
                          <span className="font-mono font-semibold text-risk-suspicious">
                            {externalHosts.join(', ')}
                          </span>
                        ) : (
                          <span className="text-ink">{t('urlSummary.landing.absent')}</span>
                        );
                      })()}
                    </p>
                    {finding.landing.metaRefresh && (
                      <p className="break-all">
                        <span className="text-muted">{t('urlSummary.landing.metaRefresh')}</span>
                        <span className="font-mono text-ink">{finding.landing.metaRefresh}</span>
                      </p>
                    )}
                  </div>
                )}

                {finding.landing && !finding.landing.fetched && (
                  <p className="text-xs text-muted">{t('urlSummary.landing.failed')}</p>
                )}

                {/* Homoglif / punycode analizi (P-K4) */}
                {finding.confusables &&
                  (finding.confusables.isPunycode ||
                    finding.confusables.confusables.length > 0) && (
                    <ConfusableBox report={finding.confusables} />
                  )}

                {/* Teknik alan adı ızgarası */}
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-line pt-3 text-xs sm:grid-cols-3">                  <div>
                    <dt className="text-muted">{t('urlSummary.grid.registrableDomain')}</dt>
                    <dd className="mt-0.5 font-mono font-semibold text-ink break-all">
                      {finding.registrableDomain || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t('urlSummary.grid.tld')}</dt>
                    <dd className="mt-0.5 font-mono font-semibold text-ink">
                      {finding.tld ? `.${finding.tld.replace(/^\./, '')}` : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t('urlSummary.grid.punycode')}</dt>
                    <dd className="mt-0.5 font-semibold text-ink">
                      {finding.isPunycode ? (
                        <span className="text-risk-suspicious">{t('urlSummary.grid.yes')}</span>
                      ) : (
                        <span>{t('urlSummary.grid.no')}</span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t('urlSummary.grid.skeleton')}</dt>
                    <dd className="mt-0.5 font-mono text-muted break-all">
                      {finding.skeleton || '—'}
                    </dd>
                  </div>
                  {typeof finding.domainAgeDays === 'number' && (
                    <div>
                      <dt className="text-muted">{t('urlSummary.grid.domainAge')}</dt>
                      <dd
                        className={`mt-0.5 font-mono font-semibold ${
                          finding.domainAgeDays < 90 ? 'text-risk-suspicious' : 'text-ink'
                        }`}
                      >
                        {t('urlSummary.grid.days', { count: finding.domainAgeDays })}
                      {finding.domainAgeSource === 'crt' && (
                        <span className="font-normal text-muted">
                          {t('urlSummary.grid.fromCert')}
                        </span>
                      )}
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
