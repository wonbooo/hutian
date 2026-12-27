const button = document.querySelector("#count");
let count = 0;
function render() {
  button.textContent = `计数 ${count}`;
}
function failed(error) {
  document.querySelector("output").textContent = error.message;
}
window.hutian
  .get("count")
  .then((value) => {
    count = Number(value || 0);
    render();
  })
  .catch((error) => {
    render();
    failed(error);
  });
button.onclick = () => {
  count++;
  render();
  window.hutian.set("count", String(count)).catch(failed);
};
document.querySelector("#share").onclick = () =>
  window.hutian.send("flows", String(count)).catch(failed);
