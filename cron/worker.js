// Tiny scheduled Worker: once an hour asks the site to import new official news, publish scheduled articles, post to social networks and ping IndexNow.
export default {
  async scheduled(event, env, ctx){
    const h = { method: 'POST', headers: { authorization: `Bearer ${env.CRON_TOKEN}` } };
    ctx.waitUntil(Promise.all([fetch(env.SITE + '/api/cron/news', h), fetch(env.SITE + '/api/cron/social', h), fetch(env.SITE + '/api/cron/indexnow', h)]));
  }
};
