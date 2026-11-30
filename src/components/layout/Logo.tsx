/** App mark, taken from the Inspectly repo logo (github.com/balitax/Inspectly). */
export function Logo({ size = 26 }: { size?: number }) {
  return <img src={`${import.meta.env.BASE_URL}logo.png`} width={size} height={size} alt="" aria-hidden draggable={false} />
}
