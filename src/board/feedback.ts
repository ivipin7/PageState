// The "Send feedback" link opens a form on GitHub. The versions are filled in, and nothing about the page goes along.
const FORM = 'https://github.com/ivipin7/PageState/issues/new';

export function feedbackLink(version: string, userAgent: string): string {
  const [, edge] = /Edg\/(\d+)/.exec(userAgent) ?? [], [, chrome] = /Chrome\/(\d+)/.exec(userAgent) ?? [];
  const system = /Windows|Macintosh|CrOS|Linux/.exec(userAgent)?.[0];
  const versions = [`PageStates ${version}`, edge ? `Edge ${edge}` : chrome && `Chrome ${chrome}`, system].filter(Boolean).join(', ');
  return `${FORM}?${new URLSearchParams({ template: 'feedback.yml', version: versions })}`;
}
