function back(
  arr: number[],
  sum: number,
  idx: number,
  ans: number[][],
  temp: number[],
) {
  if (sum == 0) {
    ans.push([...temp]);
    return;
  }
  if (idx == arr.length || sum < 0) {
    return;
  }

  temp.push(arr[idx]);
  back(arr, sum - arr[idx], idx + 1, ans, temp);
  temp.pop();
  back(arr, sum, idx + 1, ans, temp);
}

function main() {
  const arr = [1, 2, 3, 4, 5];
  const sum = 5;
  const ans: Array<Array<number>> = [];
  const temp: Array<number> = [];
  back(arr, sum, 0, ans, temp);
  console.log(ans);
}

main();
