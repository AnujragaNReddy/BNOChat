import React from 'react';

const solid = {
  chat: 'M12 3C6.5 3 2 6.8 2 11.5c0 2.600 1.400 4.900 3.500 6.500L5 21.500l4-2c1 .3 2 .4 3 .4 5.500 0 10-3.800 10-8.400S17.500 3 12 3ZM7.500 13a1.400 1.400 0 1 1 0-2.800 1.400 1.400 0 0 1 0 2.800Zm4.500 0a1.400 1.400 0 1 1 0-2.800 1.400 1.400 0 0 1 0 2.800Zm4.500 0a1.400 1.400 0 1 1 0-2.800 1.400 1.400 0 0 1 0 2.800Z',
  group: 'M8.5 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM1.5 19c0-3.5 3-5.5 7-5.5s7 2 7 5.5v1h-14v-1Zm15.500 1h5.500v-1.500c0-2.800-2.500-4.500-6-4.500-.5 0-1 0-1.400.1 1.200 1.200 1.900 2.800 1.900 4.900v1Z',
  settings: 'm10 2-.5 2.700-1.700 1-2.600-.9-2 3.400 2.100 1.800v2l-2.100 1.800 2 3.400 2.600-.9 1.700 1L10 22h4l.5-2.700 1.700-1 2.600.9 2-3.400-2.100-1.800v-2l2.100-1.800-2-3.400-2.600.9-1.700-1L14 2h-4Zm2 13.500a3.500 3.500 0 1 1 0-7 3.500 3.500 0 0 1 0 7Z',
  more: 'M12 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm0 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm0 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  send: 'M21.500 2.500 2.500 10l7 3.500 8-7-6.500 8.500 4.500 6.500 6-19Z',
};

const line = {
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 5 5',
  smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-4-7c1 1.700 2.300 2.500 4 2.500s3-.8 4-2.500M9 9.500v.1m6-.1v.1',
  back: 'm14 5-7 7 7 7',
  close: 'm6 6 12 12M18 6 6 18',
  exit: 'M10 4H5v16h5m5-12 4 4-4 4m4-4H9',
  check: 'm5 12.500 4.500 4.500L19 7',
};

export function Icon({ name }) {
  if (name === 'google') {
    return (
      <svg className="icon" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#4285F4" d="M45 24.500c0-1.600-.1-2.700-.4-3.900H24v7.100h12.100c-.2 1.800-1.600 4.400-4.500 6.200l6.500 5.100C42.200 35.200 45 30.300 45 24.500Z" />
        <path fill="#34A853" d="M24 46c5.900 0 10.900-2 14.500-5.300l-6.900-5.400c-1.800 1.300-4.300 2.200-7.600 2.200-5.800 0-10.700-3.800-12.500-9.100l-6.700 5.200C8.400 40.900 15.600 46 24 46Z" />
        <path fill="#FBBC05" d="M11.500 28.400a13.500 13.500 0 0 1 0-8.800l-6.900-5.400a22 22 0 0 0 0 19.600l6.900-5.400Z" />
        <path fill="#EA4335" d="M24 10.500c4.100 0 6.900 1.800 8.500 3.300l6.200-6C34.900 4.200 29.900 2 24 2 15.600 2 8.400 7.100 4.600 14.200l6.900 5.400C13.300 14.300 18.200 10.500 24 10.500Z" />
      </svg>
    );
  }
  if (solid[name]) {
    return (
      <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" fillRule="evenodd" d={solid[name]} />
      </svg>
    );
  }
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d={line[name]} />
    </svg>
  );
}

export function LogoMark({ className }) {
  return (
    <svg className={className} viewBox="0 0 40 40" aria-hidden="true">
      <path fill="#6f55d3" d="M13 2h14c7 0 11 4 11 11v10c0 7-4 11-11 11H15l-9 4c-2 1-3 0-3-2V13C3 6 6 2 13 2Z" />
      <g fill="#fff"><circle cx="13" cy="18" r="2.5" /><circle cx="20.5" cy="18" r="2.5" /><circle cx="28" cy="18" r="2.5" /></g>
    </svg>
  );
}

export function Logo() {
  return <div className="logo"><LogoMark /><span>YOU&amp;ME</span></div>;
}
