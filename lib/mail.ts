import { formatDate } from './dates.ts';
import type { Visitor } from './data.ts';

type Draft = { to: string[]; subject: string; body: string };

const CRLF = '\r\n';
export function links(d: Draft): { mailto: string; gmail: string } {
  const to = d.to.join(',');
  return {
    mailto: `mailto:${to}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`,
    gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`,
  };
}

// The order and spelling the committee uses in its voting mail.
const VOTE_LIST: [string, string][] = [
  ['priyanka', 'Priyanka'], ['pratik', 'Pratikbhai'], ['rushab', 'Rushabh'], ['rishab', 'Rishabh'], ['hitansh', 'Hitansh'],
  ['yesha', 'Yesha'], ['soham', 'Soham'], ['dhariya', 'Dhhairyabhai'], ['dhairya', 'Dhhairyabhai'], ['chinmay', 'Chinmay'],
];
const word = { yes: 'Yes', no: 'No', abstain: 'Abstain' } as const;

export function votingMail(v: Visitor, members: { id: number; name: string; email: string }[],
  votes: { member_id: number; vote: 'yes' | 'no' | 'abstain' }[]): Draft {
  const rows: string[] = [];
  const used = new Set<number>();
  const line = (label: string, m?: { id: number }) => {
    const vote = m && votes.find((x) => x.member_id === m.id);
    rows.push(`${label} - ${vote ? word[vote.vote] : ''}`.trimEnd());
    if (m) used.add(m.id);
  };
  for (const [key, label] of VOTE_LIST) {
    const m = members.find((x) => x.name.toLowerCase().startsWith(key) && !used.has(x.id));
    if (m || key !== 'dhairya') line(label, m);
  }
  for (const m of members.filter((x) => !used.has(x.id))) line(m.name, m);
  return {
    to: members.map((m) => m.email).filter(Boolean),
    subject: `OV for ${v.name} - ${v.company} into category of ${v.category}`,
    body: [
      `Name:- ${v.name}`, '', `Company Name:- ${v.company}`, '', `Inclusions : ${v.inclusions}`, '', `Exclusions : ${v.exclusions}`, '',
      'Voting by M Com Team', '', ...rows, '', 'Remarks shared in M Com Group.',
    ].join(CRLF),
  };
}

export function welcomeMail(v: Visitor): Draft {
  return {
    to: v.email ? [v.email] : [],
    subject: `Welcome to JBN AAGAM - ${v.company || v.name}`,
    body: [
      `Dear ${v.name},`, '',
      'Congratulations! Welcome to JBN AAGAM.', '',
      'We are delighted to share that your membership has been approved by the M-Com.', '',
      `Company: ${v.company}`, `Your category: ${v.category}`, '',
      `Inclusions: ${v.inclusions}`, `Exclusions: ${v.exclusions}`, '',
      ...(v.induction_date ? [`Induction date: ${formatDate(v.induction_date)}`, ''] : []),
      'We look forward to growing together with you.', '',
      'Warm regards,', 'M-Com Team', 'JBN AAGAM',
    ].join(CRLF),
  };
}
