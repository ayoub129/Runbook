export default {
  async redirects() {
    return [
      {source:'/index.html',destination:'/',permanent:true},
      {source:'/contact.html',destination:'/contact',permanent:true},
      {source:'/sample-guide.html',destination:'/sample-guide',permanent:true},
      {source:'/pricing.html',destination:'/#pricing',permanent:true},
      {source:'/blog.html',destination:'/',permanent:true}
    ];
  }
};
