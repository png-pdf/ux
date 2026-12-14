const publicURL='https://png-pdf.github.io/ux/';
export function smokeSettings(env=process.env){
 const isCI=Boolean(env.CI);
 if(isCI&&!env.SMOKE_BASE_URL)throw Error('SMOKE_BASE_URL is required in CI.');
 let url;
 try{url=new URL(env.SMOKE_BASE_URL||publicURL);}catch{throw Error('SMOKE_BASE_URL is invalid.');}
 if(!url.pathname.endsWith('/'))url.pathname+='/';
 // Credentials must never be sent to a different host/path via a bad job output.
 if(url.href!==publicURL)throw Error('SMOKE_BASE_URL must match the configured public site.');
 const expectedSHA=env.SMOKE_EXPECTED_SHA;
 if((isCI&&!expectedSHA)||(expectedSHA&&!/^[a-f0-9]{40}$/.test(expectedSHA)))throw Error('SMOKE_EXPECTED_SHA must be a complete commit ID.');
 if(isCI&&(!env.SMOKE_TEST_EMAIL||!env.SMOKE_TEST_PASSWORD))throw Error('SMOKE_TEST_EMAIL and SMOKE_TEST_PASSWORD are required in CI.');
 return {baseURL:url.href,expectedSHA,isCI};
}
