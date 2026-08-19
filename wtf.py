from functools import cache
class Solution:
	def perfectSum(self, arr, target):
		# code here
		ans=[]

		@cache
	    def dfs(idx,target,temp):
	        if target==0:
	            ans.append(list(temp))
	            return
	        if target < 0 or target>=idx:
	            return


	        dfs(idx+1,target-arr[idx],temp+(arr[idx],))

	        dfs(idx+1,target,temp)
	  dfs(0,target,())
	  return len(ans)
