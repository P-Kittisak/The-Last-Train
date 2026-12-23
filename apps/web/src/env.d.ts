declare module 'virtual:asset-hashes' {
  /** Content hashes of the files in `public`. Empty during development. */
  const hashes: Readonly<Record<string, string>>;
  export default hashes;
}
