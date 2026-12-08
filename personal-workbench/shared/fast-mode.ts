/** Paseo's ⚡ control writes `fast_mode` (toggle) or `service_tier` (select), depending on the provider. */
export const isFast=(options:Readonly<Record<string,unknown>>)=>options.fast_mode===true||options.service_tier==='fast'||options.service_tier==='priority';
