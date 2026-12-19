// Playwright intercepts this module in the test tab only. Never shipped with the app.
export async function fixture(page) {
  await page.route("**/local/rooms", (route) => route.fulfill({ json: {} }));
  await page.route("**/src/auth/service.ts*", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `
 export const identityToken=()=>"offline";export const configured=true
 export const session=async()=>sessionStorage.fixture?{name:'Robin',id:'1',email:'robin@example.test'}:null
 export async function login(email,password){if(password==='wrong')throw Error('Invalid credentials');sessionStorage.fixture='1';return session()}
 export async function logout(){sessionStorage.removeItem('fixture')}
 export const availability=async()=>true,register=async()=>false,verify=async()=>{},resend=verify,reset=verify,requestReset=verify
 `,
    }),
  );
}
export async function enterGame(page) {
  await page.click(".enter");
  await page.fill("[name=email]", "robin@example.test");
  await page.fill("[name=password]", "fixture");
  await page.click(".primary");
  await page.click("[aria-label=Cranberry]");
  await page.click("text=Continue");
  await page.click("text=Enter Village");
  await page.waitForSelector("main.inside");
}
