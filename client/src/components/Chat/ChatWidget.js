import { useLocalization } from "../../context/LocalizationContext";
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Button, Badge, List, Avatar, Input, Drawer, Typography, Tooltip, Upload, Image, message, Modal } from 'antd';
import { MessageOutlined, UserOutlined, SendOutlined, ArrowLeftOutlined, PaperClipOutlined, FileOutlined, PictureOutlined, DeleteOutlined, SoundOutlined, NotificationOutlined } from '@ant-design/icons';
import { messagesAPI } from '../../services/api';
import wsService from '../../services/websocket';
import moment from 'moment';
const {
  Text
} = Typography;
const ChatWidget = () => {
  const {
    t
  } = useLocalization();
  // State
  const [isOpen, setIsOpen] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [attachment, setAttachment] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcasting, setBroadcasting] = useState(false);

  // Refs
  const messagesEndRef = useRef(null);
  const selectedUserRef = useRef(null);
  const isOpenRef = useRef(false);
  const hasFetchedRef = useRef(false);
  const notificationSoundRef = useRef(null);

  // Initialize notification sound
  useEffect(() => {
    // Create audio element for notification sound
    notificationSoundRef.current = new Audio('data:audio/wav;base64,UklGRl9vT19LRUZBVEFmb3JtYXQAAAAB');
    // Use a simple beep sound
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    notificationSoundRef.current = {
      audioContext
    };
  }, []);

  // Play notification sound
  const playNotificationSound = useCallback(() => {
    try {
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();
      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);
      oscillator.frequency.value = 800; // Frequency in Hz
      oscillator.type = 'sine';
      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.3);
      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.3);
    } catch (e) {
      console.log('Could not play notification sound:', e);
    }
  }, []);

  // Get current user from localStorage (stable reference)
  const currentUserRef = useRef(null);
  if (!currentUserRef.current) {
    const stored = localStorage.getItem('user');
    currentUserRef.current = stored ? JSON.parse(stored) : null;
  }
  const currentUser = currentUserRef.current;

  // Keep refs in sync
  useEffect(() => {
    selectedUserRef.current = selectedUser;
  }, [selectedUser]);
  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  // Stable fetchConversations with useCallback
  const fetchConversations = useCallback(async () => {
    if (!currentUser) return;
    try {
      const users = await messagesAPI.getConversations();
      setConversations(users);
      const total = users.reduce((sum, u) => sum + (u.unread_count || 0), 0);
      setUnreadTotal(total);
    } catch (error) {
      console.error('Error fetching conversations:', error);
    }
  }, [currentUser]);

  // Load messages for a user
  const loadMessages = useCallback(async userId => {
    if (!currentUser) return;
    try {
      const history = await messagesAPI.getMessages(userId);
      setMessages(history);
      await messagesAPI.markAsRead(userId);
      // Don't call fetchConversations here to avoid potential loops
    } catch (error) {
      console.error('Error loading messages:', error);
    }
  }, [currentUser]);

  // WebSocket setup - runs only once
  useEffect(() => {
    if (!currentUser) return;

    // Connect to WebSocket
    wsService.connect(currentUser.id);
    setWsConnected(true);

    // Message handler
    const handleIncomingMessage = msg => {
      console.log('Received chat message:', msg);

      // Play notification sound
      playNotificationSound();

      // If we're chatting with the sender, add to messages
      if (selectedUserRef.current && selectedUserRef.current.id === msg.sender_id) {
        setMessages(prev => {
          // Avoid duplicates
          if (prev.some(m => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        // Mark as read since we're viewing
        messagesAPI.markAsRead(msg.sender_id).catch(console.error);
      }

      // Update unread count if drawer is open
      if (isOpenRef.current) {
        fetchConversations();
      } else {
        // Just increment unread
        setUnreadTotal(prev => prev + 1);
      }
    };
    wsService.on('chat_message', handleIncomingMessage);

    // Cleanup
    return () => {
      if (wsService.removeListener) {
        wsService.removeListener('chat_message', handleIncomingMessage);
      }
    };
  }, []); // Empty dependency - only run once

  // Scroll to bottom when messages change
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({
        behavior: 'smooth'
      });
    }
  }, [messages]);

  // Load messages when user is selected
  useEffect(() => {
    if (selectedUser) {
      loadMessages(selectedUser.id);
    }
  }, [selectedUser, loadMessages]);

  // Send message
  const sendMessage = async () => {
    if (!newMessage.trim() && !attachment || !selectedUser) return;
    try {
      setUploading(true);
      let sentMsg;
      if (attachment) {
        // Send with attachment
        const formData = new FormData();
        formData.append('receiverId', selectedUser.id);
        formData.append('content', newMessage.trim() || '');
        formData.append('attachment', attachment);
        sentMsg = await messagesAPI.sendMessageWithAttachment(formData);
      } else {
        // Send text only
        sentMsg = await messagesAPI.sendMessage({
          receiverId: selectedUser.id,
          content: newMessage
        });
      }
      setMessages(prev => [...prev, sentMsg]);
      setNewMessage('');
      setAttachment(null);
    } catch (error) {
      console.error('Error sending message:', error);
      message.error('Failed to send message');
    } finally {
      setUploading(false);
    }
  };

  // Handle attachment selection
  const handleAttachment = info => {
    const file = info.file;
    if (file.size > 10 * 1024 * 1024) {
      // 10MB limit
      message.error('File size must be less than 10MB');
      return;
    }
    setAttachment(file);
  };

  // Remove attachment
  const removeAttachment = () => {
    setAttachment(null);
  };

  // Send broadcast message
  const sendBroadcast = async () => {
    if (!broadcastMessage.trim()) {
      message.warning('Please enter a message to broadcast');
      return;
    }
    try {
      setBroadcasting(true);
      const result = await messagesAPI.broadcast(broadcastMessage);
      message.success(`Broadcast sent to ${result.count} users`);
      setBroadcastMessage('');
      setShowBroadcast(false);
    } catch (error) {
      console.error('Error sending broadcast:', error);
      if (error.response?.status === 403) {
        message.error('Only admin/manager can send broadcast messages');
      } else {
        message.error('Failed to send broadcast');
      }
    } finally {
      setBroadcasting(false);
    }
  };

  // Toggle drawer
  const toggleOpen = () => {
    const newState = !isOpen;
    setIsOpen(newState);
    if (newState && !hasFetchedRef.current) {
      fetchConversations();
      hasFetchedRef.current = true;
    } else if (newState) {
      fetchConversations();
    } else {
      setSelectedUser(null);
    }
  };

  // Render attachment preview in message
  const renderAttachment = msg => {
    if (!msg.attachment_url) return null;
    const isImage = msg.attachment_type?.startsWith('image/');
    const url = `http://localhost:3001${msg.attachment_url}`;
    if (isImage) {
      return <div style={{
        marginTop: 8
      }}>
                    <Image src={url} alt="attachment" style={{
          maxWidth: 200,
          maxHeight: 200,
          borderRadius: 8
        }} />
                </div>;
    }
    return <a href={url} target="_blank" rel="noopener noreferrer" style={{
      display: 'flex',
      alignItems: 'center',
      gap: 4,
      marginTop: 8,
      padding: '4px 8px',
      background: 'rgba(255,255,255,0.2)',
      borderRadius: 4
    }}>
                <FileOutlined /> {msg.attachment_name || 'Download file'}
            </a>;
  };
  if (!currentUser) return null;
  return <div style={{
    position: 'fixed',
    bottom: 30,
    right: 30,
    zIndex: 1000
  }}>
            <Badge count={unreadTotal} offset={[-5, 5]}>
                <Button type="primary" shape="circle" icon={<MessageOutlined style={{
        fontSize: 24
      }} />} size="large" style={{
        width: 60,
        height: 60,
        boxShadow: '0 4px 20px rgba(24, 144, 255, 0.4)',
        background: 'linear-gradient(135deg, #1890ff 0%, #096dd9 100%)'
      }} onClick={toggleOpen} />
            </Badge>

            <Drawer title={selectedUser ? <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 12
    }}>
                        <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => setSelectedUser(null)} style={{
        marginLeft: -8
      }} />
                        <Avatar icon={<UserOutlined />} style={{
        background: '#1890ff'
      }} />
                        <span style={{
        fontWeight: 600
      }}>{selectedUser.username}</span>
                    </div> : <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      width: '100%'
    }}>
                        <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8
      }}>
                            <MessageOutlined style={{
          fontSize: 20
        }} />
                            <span>{t("auto.messages")}</span>
                        </div>
                        <Tooltip title={t("auto.broadcast_to_all_users")}>
                            <Button type="text" icon={<NotificationOutlined />} onClick={() => setShowBroadcast(true)} style={{
          color: '#faad14'
        }} />
                        </Tooltip>
                    </div>} placement="right" onClose={() => setIsOpen(false)} open={isOpen} closeIcon={!selectedUser} styles={{
      wrapper: {
        width: 420
      },
      body: {
        padding: 0,
        display: 'flex',
        flexDirection: 'column',
        height: '100%'
      },
      header: {
        borderBottom: '1px solid #f0f0f0'
      }
    }}>
                {!selectedUser ?
      // Conversations List
      <List itemLayout="horizontal" dataSource={conversations} locale={{
        emptyText: 'No conversations yet'
      }} style={{
        flex: 1,
        overflowY: 'auto'
      }} renderItem={user => <List.Item style={{
        padding: '16px 20px',
        cursor: 'pointer',
        transition: 'all 0.2s',
        borderBottom: '1px solid #f5f5f5'
      }} className="chat-conversation-item" onClick={() => setSelectedUser(user)}>
                                <List.Item.Meta avatar={<Badge dot={user.unread_count > 0} offset={[-2, 2]}>
                                            <Avatar icon={<UserOutlined />} style={{
            background: '#1890ff'
          }} />
                                        </Badge>} title={<div style={{
          display: 'flex',
          justifyContent: 'space-between'
        }}>
                                            <span style={{
            fontWeight: user.unread_count ? 600 : 400
          }}>
                                                {user.username}
                                            </span>
                                            {user.last_message_time && <Text type="secondary" style={{
            fontSize: 12
          }}>
                                                    {moment(user.last_message_time).fromNow(true)}
                                                </Text>}
                                        </div>} description={<div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
                                            <Text ellipsis style={{
            maxWidth: 220,
            color: user.unread_count ? '#1890ff' : 'rgba(0,0,0,0.45)',
            fontWeight: user.unread_count ? 500 : 400
          }}>
                                                {user.last_message || 'No messages yet'}
                                            </Text>
                                            {user.unread_count > 0 && <Badge count={user.unread_count} style={{
            backgroundColor: '#1890ff'
          }} />}
                                        </div>} />
                            </List.Item>} /> :
      // Chat View
      <>
                        {/* Messages Container */}
                        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: 16,
          background: 'linear-gradient(180deg, #f8f9fa 0%, #ffffff 100%)'
        }}>
                            {messages.length === 0 ? <div style={{
            textAlign: 'center',
            padding: 40,
            color: 'rgba(0,0,0,0.45)'
          }}>{t("auto.no_messages_yet_start_the_conv")}</div> : messages.map(msg => {
            const isMe = msg.sender_id === currentUser.id;
            return <div key={msg.id} style={{
              display: 'flex',
              justifyContent: isMe ? 'flex-end' : 'flex-start',
              marginBottom: 12
            }}>
                                            <div style={{
                maxWidth: '75%',
                padding: '10px 14px',
                background: isMe ? 'linear-gradient(135deg, #1890ff 0%, #096dd9 100%)' : 'white',
                color: isMe ? 'white' : '#333',
                borderRadius: isMe ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                boxShadow: '0 2px 8px rgba(0,0,0,0.08)'
              }}>
                                                {msg.content && <div>{msg.content}</div>}
                                                {renderAttachment(msg)}
                                                <div style={{
                  fontSize: 10,
                  textAlign: 'right',
                  marginTop: 4,
                  opacity: 0.7
                }}>
                                                    {moment(msg.created_at).format('HH:mm')}
                                                </div>
                                            </div>
                                        </div>;
          })}
                            <div ref={messagesEndRef} />
                        </div>

                        {/* Attachment Preview */}
                        {attachment && <div style={{
          padding: '8px 16px',
          background: '#f5f5f5',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTop: '1px solid #e8e8e8'
        }}>
                                <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8
          }}>
                                    {attachment.type?.startsWith('image/') ? <PictureOutlined style={{
              color: '#1890ff'
            }} /> : <FileOutlined style={{
              color: '#1890ff'
            }} />}
                                    <Text ellipsis style={{
              maxWidth: 250
            }}>{attachment.name}</Text>
                                </div>
                                <Button type="text" danger icon={<DeleteOutlined />} onClick={removeAttachment} size="small" />
                            </div>}

                        {/* Input Area */}
                        <div style={{
          padding: 12,
          borderTop: '1px solid #f0f0f0',
          background: 'white',
          display: 'flex',
          alignItems: 'center',
          gap: 8
        }}>
                            <Upload beforeUpload={() => false} onChange={handleAttachment} showUploadList={false} accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt">
                                <Tooltip title={t("auto.attach_file")}>
                                    <Button type="text" icon={<PaperClipOutlined style={{
                fontSize: 20
              }} />} style={{
                color: attachment ? '#1890ff' : undefined
              }} />
                                </Tooltip>
                            </Upload>
                            <Input placeholder={t("auto.type_a_message")} value={newMessage} onChange={e => setNewMessage(e.target.value)} onPressEnter={sendMessage} style={{
            borderRadius: 20
          }} disabled={uploading} />
                            <Button type="primary" icon={<SendOutlined />} onClick={sendMessage} loading={uploading} style={{
            borderRadius: '50%',
            width: 40,
            height: 40
          }} />
                        </div>
                    </>}
            </Drawer>

            <style>{`
                .chat-conversation-item:hover {
                    background-color: #f8f9fa !important;
                }
            `}</style>

            {/* Broadcast Modal */}
            <Modal title={<div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 8
    }}>
                        <NotificationOutlined style={{
        color: '#faad14'
      }} />
                        <span>{t("auto.broadcast_message")}</span>
                    </div>} open={showBroadcast} onCancel={() => {
      setShowBroadcast(false);
      setBroadcastMessage('');
    }} onOk={sendBroadcast} okText={t("auto.send_to_all")} okButtonProps={{
      loading: broadcasting,
      icon: <SendOutlined />,
      style: {
        background: '#faad14',
        borderColor: '#faad14'
      }
    }} cancelButtonProps={{
      disabled: broadcasting
    }}>
                <div style={{
        marginBottom: 16
      }}>
                    <Text type="secondary">{t("auto.this_message_will_be_sent_to_a")}</Text>
                </div>
                <Input.TextArea placeholder={t("auto.enter_your_broadcast_message")} value={broadcastMessage} onChange={e => setBroadcastMessage(e.target.value)} rows={4} maxLength={500} showCount disabled={broadcasting} />
            </Modal>
        </div>;
};
export default ChatWidget;