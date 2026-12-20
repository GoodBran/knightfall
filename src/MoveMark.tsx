import type { Grade } from './grading'

export type Mark = Grade | 'Retry'

function Exclaim() {
  return (
    <>
      <path d="M-2.35-7.6Q-2.45-9.6-.6-9.6H.6Q2.45-9.6 2.35-7.6L1.8.8Q1.7 2 0 2T-1.8.8Z" />
      <circle cy="7" r="2.35" />
    </>
  )
}
function Question() {
  return (
    <>
      <path
        d="M-3.7-4.6C-3.2-9.4 4-9.2 4-4.5C4-1.6 0-1.5 0 0.9"
        stroke="currentColor"
        fill="none"
        strokeWidth="3.5"
      />
      <circle cy="7" r="2.15" />
    </>
  )
}

function Symbol({ mark }: { mark: Mark }) {
  switch (mark) {
    case 'Brilliant':
      return (
        <g transform="translate(16 16) skewX(-8)">
          <g transform="translate(-4 0)">
            <Exclaim />
          </g>
          <g transform="translate(4 0)">
            <Exclaim />
          </g>
        </g>
      )
    case 'Great':
      return (
        <g transform="translate(16 16) skewX(-8) scale(1.06)">
          <Exclaim />
        </g>
      )
    case 'Best':
      return (
        <path
          d="m16 5.6 3.2 6.55 7.2 1.04-5.2 5.07 1.22 7.16L16 22.05 9.58 25.42l1.22-7.16-5.2-5.07 7.2-1.04Z"
          stroke="currentColor"
          strokeWidth="1.55"
        />
      )
    case 'Excellent':
      return (
        <path
          d="M5.9 16.8 10 21 19 11 M15.9 19.7 17.2 21 26.2 11"
          stroke="currentColor"
          strokeWidth="3.3"
          fill="none"
        />
      )
    case 'Good':
      return <path d="m8.3 16.4 5.2 5.2L24 10.4" stroke="currentColor" strokeWidth="4.2" fill="none" />
    case 'Inaccuracy':
      return (
        <g transform="translate(16 16) skewX(-5) scale(.93)">
          <g transform="translate(-4.6 0)">
            <Question />
          </g>
          <g transform="translate(6.1 0)">
            <Exclaim />
          </g>
        </g>
      )
    case 'Mistake':
      return (
        <g transform="translate(16 16) skewX(-5) scale(1.04)">
          <Question />
        </g>
      )
    case 'Miss':
      return (
        <>
          {/* An off-target shot. The gap stays open even at notation size. */}
          <path
            d="M23.3 16.5a8.55 8.55 0 1 1-7.8-7.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.25"
          />
          <circle cx="14.8" cy="17.2" r="3.1" />
          <circle cx="22.8" cy="9.2" r="2.7" />
        </>
      )
    case 'Blunder':
      return (
        <g transform="translate(16 16) skewX(-4) scale(.83 .90)">
          <g transform="translate(-6.6 0)">
            <Question />
          </g>
          <g transform="translate(6.6 0)">
            <Question />
          </g>
        </g>
      )
    case 'Retry':
      return <path d="m10 10 12 12m-12 0 12-12" stroke="currentColor" strokeWidth="4.6" fill="none" />
  }
}
export function MoveMark({ mark, className = '' }: { mark: Mark; className?: string }) {
  return (
    <span className={'move-mark ' + className} data-grade={mark} aria-hidden>
      <svg key={mark} viewBox="0 0 32 32" strokeLinecap="round" strokeLinejoin="round" fill="currentColor">
        <Symbol mark={mark} />
      </svg>
    </span>
  )
}
