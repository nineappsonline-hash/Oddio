import Foundation
func check(_ actual: Int?, _ expected: Int?, _ label: String) {
    guard actual == expected else { fatalError(label) }
}
check(OddioQueuePolicy.next(index: 0,count: 3,offset: 1,repeatMode: "off"),1,"next")
check(OddioQueuePolicy.next(index: 0,count: 3,offset: -1,repeatMode: "off"),nil,"first")
check(OddioQueuePolicy.next(index: 2,count: 3,offset: 1,repeatMode: "all"),0,"wrap forward")
check(OddioQueuePolicy.next(index: 0,count: 3,offset: -1,repeatMode: "all"),2,"wrap backward")
check(OddioQueuePolicy.ended(index: 1,count: 3,repeatMode: "one"),1,"repeat one")
check(OddioQueuePolicy.ended(index: 0,count: 1,repeatMode: "all"),0,"single repeat")
check(OddioQueuePolicy.ended(index: 2,count: 3,repeatMode: "off"),nil,"end")
check(OddioQueuePolicy.failed(index: 0,count: 3,wantsPlayback: true),1,"skip failed")
check(OddioQueuePolicy.failed(index: 2,count: 3,wantsPlayback: true),nil,"no endless loop")
check(OddioQueuePolicy.failed(index: 0,count: 3,wantsPlayback: false),nil,"paused")
check(OddioQueuePolicy.next(index: -1,count: 3,offset: 1,repeatMode: "all"),nil,"invalid index")
print("Native queue policy passed")
