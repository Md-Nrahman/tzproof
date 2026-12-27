// Every way to read the clock. All of them must show the same time.
module.exports = () => {
  class MyDate extends Date {}
  const format = new Intl.DateTimeFormat('en-US', {year: 'numeric'});
  return {
    'new Date()': new Date().getFullYear(),
    'Date.now()': new Date(Date.now()).getFullYear(),
    'Date()': Number(Date().split(' ')[3]),
    'new Date(Date.now())': new Date(Date.now()).getFullYear(),
    subclass: new MyDate().getFullYear(),
    'Intl format': Number(format.format()),
    'Intl formatToParts': Number(format.formatToParts()[0].value),
    ...(globalThis.Temporal && {
      'Temporal instant': Temporal.Now.instant().toZonedDateTimeISO('UTC').year,
      'Temporal date': Temporal.Now.plainDateISO().year,
    }),
  };
};
