export const authorized = (req: Request) => {
  const p = process.env.APP_PASSCODE;
  return !p || req.headers.get("x-passcode") === p;
};
