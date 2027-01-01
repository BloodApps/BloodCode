// Serves the website, and forwards the address of the earlier name, bloodrunner.bloodapps.org, to the new one.
export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname !== 'bloodrunner.bloodapps.org') return env.ASSETS.fetch(request);
    url.hostname = 'bloodcode.bloodapps.org';
    return Response.redirect(url.toString(), 301);
  },
};
